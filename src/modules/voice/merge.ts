// Checking Apple Intelligence's reading of a spoken sentence against what was said (see understand.ts).
//
// The model understands any wording ("milk for Nirob and Anfal, share with both of them, paid by Nirob"),
// but it can also make things up, so nothing it says is taken on trust:
//   - an amount must be a number that was actually said (the rules' own reading wins when they found one)
//   - the item name must be made of words that were said ("milk" can't become "Milk 3L")
//   - people are matched to real housemates by sound and spelling; unsure ones become "Did you mean…?"
//   - the day is worked out by the app from the words for it, never by the model
//   - a category the rules are sure of (said out loud, your own habit, a clear word) wins over the model's
//   - the model never decides on its own: phones without it, or when it fails, get the rules' answer
import { COST_CATEGORIES } from "../receipt/types";
import { COST_NAME_MAX, COST_NAME_MIN } from "../receipt/normalize";
import { nameScore, readName, similarity } from "./names";
import { numbersSaid, readDate, type NameGuess, type SpokenContext, type SpokenCost } from "./parseSpokenCost";

export type UnderstoodCost = SpokenCost & { by: "apple" | "rules" };

/** What the model makes of a sentence, untrusted (same shape as modules/receipt-ai AppleAiSpokenCost) */
export type AiReading = {
  name?: string;
  amount?: number;
  category?: string;
  paidBy?: string;
  sharedWith?: string[];
  everyone?: boolean;
  when?: string;
};

const words = (s: string) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9'\s-]/g, " ")
    .split(/\s+/)
    .filter(Boolean);


/** The model's name, if every real word of it was said (allowing for small spelling differences) */
export function nameFromWordsSaid(name: string | undefined, sentence: string): string | null {
  const clean = String(name ?? "")
    .replace(/[^\p{L}\d'&\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length < COST_NAME_MIN) return null;
  const said = words(sentence);
  const ok = words(clean).every(
    (w) => w.length < 3 || said.some((s) => s === w || (s.length >= 3 && similarity(s, w) >= 0.88) || s.replace(/-/g, "") === w.replace(/-/g, ""))
  );
  if (!ok) return null;
  return clean.length > COST_NAME_MAX ? clean.slice(0, COST_NAME_MAX).trim() : clean;
}

/** The model's people -> member ids, with "Did you mean…?" for names that aren't surely anyone */
/** Words that say someone else paid */
const PAYER_WORDS = /\b(?:paid|pays|pay|bought|buy|covered|cover|shouted|shout|treated|got it|got this|card|by)\b/;
/** "split with X", "share it with X", "halves with X" (not "with both of them", which points back) */
const SPLIT_WITH = /\b(?:split|share|shared|sharing|halves|halve)\s+(?:it\s+|this\s+)?(?:with|between)\s+(?!both\b|them\b|the two\b|those\b)/;
/** Words that say the whole house shares it */
const HOUSE_WORDS = /\b(?:everyone|everybody|all|house|housemates|whole|each)\b/;

function peopleFrom(ai: AiReading, ctx: SpokenContext, sentence: string) {
  const said = words(sentence);
  const saidText = said.join(" ");
  /** The model named someone: only if a word that sounds like them was said (it can't add people) */
  const wasSaid = (name: string) => {
    const w = words(name);
    if (!w.length) return false;
    return w.some((part) => part.length >= 2 && said.some((s) => s === part || (s.length >= 3 && nameScore(s, part) >= 0.7)));
  };
  const me = ctx.meId;
  const others = ctx.members.filter((m) => m.id !== me);
  const everyone = ctx.members.map((m) => m.id);
  const guesses: NameGuess[] = [];
  const cap = (w: string) => (w ? w[0].toUpperCase() + w.slice(1) : w);
  const isMe = (n: string) => /^(?:me|myself|i|us|we)$/i.test(n.trim());

  const resolve = (name: string, role: NameGuess["role"]): string | null => {
    const n = String(name ?? "").trim();
    if (!n) return null;
    if (isMe(n)) return me;
    if (!wasSaid(n)) return null;
    // The model writes the listed spelling when it matched; check it anyway
    const read = readName(n, others);
    if (read.id) return read.id;
    if (read.suggestions.length) guesses.push({ heard: cap(n), role, options: read.suggestions });
    return null;
  };

  // Someone else paid only if the sentence says so ("paid by", "Liam bought it", "on Priya's card")
  const payerSaid = typeof ai.paidBy === "string" ? ai.paidBy : "";
  const paidBy = payerSaid && (isMe(payerSaid) || PAYER_WORDS.test(saidText)) ? resolve(payerSaid, "paidBy") : null;
  let split: string[] | null = null;
  if (ai.everyone && HOUSE_WORDS.test(saidText)) split = everyone;
  else if (Array.isArray(ai.sharedWith) && ai.sharedWith.length) {
    const ids = ai.sharedWith.map((n) => resolve(String(n), "split")).filter((id): id is string => !!id);
    split = [...new Set(ids)];
  }
  const payer = paidBy && paidBy !== me ? paidBy : null;
  // "split with Priya" when you paid: you and Priya (as the rules read it), even if the model left you out
  if (!payer && me && split?.length && !split.includes(me) && SPLIT_WITH.test(saidText)) split = [me, ...split];
  // Someone else paid and nobody is named to share it: the house shares it
  if (payer && (!split || !split.length)) split = everyone;
  // Only you: not a split
  if (split && (split.length === 0 || (split.length === 1 && split[0] === me))) split = null;
  return { said: !!split || !!payer || guesses.length > 0, split, paidBy: payer, guesses };
}

/** The rules' answer, improved by the model's reading wherever that reading checks out */
export function mergeReading(rules: SpokenCost, ai: AiReading, sentence: string, ctx: SpokenContext): UnderstoodCost {
  // Amount: the rules read numbers well; the model's only counts if it was said
  let amount = rules.amount;
  if (amount === null && typeof ai.amount === "number" && ai.amount > 0) {
    const said = numbersSaid(sentence);
    if (said.some((n) => Math.abs(n - ai.amount!) < 0.005)) amount = Math.round(ai.amount * 100) / 100;
  }

  // Name: the model's, when it's the words that were said (the rules keep leftovers like "for Nirob and")
  const name = nameFromWordsSaid(ai.name, sentence) ?? rules.name;

  // Category: a sure one from the rules first, then the model's
  const valid = (c: unknown): c is string => typeof c === "string" && (COST_CATEGORIES as readonly string[]).includes(c);
  const aiCategory = valid(ai.category) ? ai.category : null;
  const category = rules.category ?? aiCategory;
  const categoryChoices = category
    ? []
    : [...new Set([...(aiCategory ? [aiCategory] : []), ...rules.categoryChoices])].slice(0, 3);

  // People: when the rules are sure who (every name heard is a housemate, nothing left to guess), they stand:
  // the small on-device model drops or adds people more often than the rules misread a plain list. The model's
  // reading is for when the rules are unsure: misheard names, or people said in a way the rules don't follow.
  const people = peopleFrom(ai, ctx, sentence);
  const rulesSure = (!!rules.split || !!rules.paidBy) && !rules.nameGuesses.length;
  // A "split" with only the person who paid isn't a split anyone meant
  const onlyPayer = !!people.split && people.split.length === 1 && people.split[0] === people.paidBy;
  const usePeople =
    !rulesSure && !onlyPayer && (people.said || (!rules.split && !rules.paidBy && !rules.nameGuesses.length));
  const split = usePeople ? people.split : rules.split;
  const paidBy = usePeople ? people.paidBy : rules.paidBy;
  const nameGuesses = usePeople ? people.guesses : rules.nameGuesses;

  // Day: worked out by the app from the words for it
  const date = rules.date ?? readDate(String(ai.when ?? ""), ctx.today);

  const notes = rules.notes.filter((n) => !/didn.t catch an amount/i.test(n));
  if (amount === null) notes.unshift("I didn’t catch an amount.");

  return {
    name,
    amount,
    category,
    categoryChoices,
    date,
    split,
    paidBy,
    unknownNames: nameGuesses.map((g) => g.heard),
    nameGuesses,
    notes,
    by: "apple",
  };
}
