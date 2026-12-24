// Checking Apple Intelligence's reading of a spoken sentence against what was said (see understand.ts).
//
// The model understands any wording ("milk for Nirob and Anfal, share with both of them, paid by Nirob"),
// but it can also make things up, so nothing it says is taken on trust:
//   - an amount must be a number that was actually said (the rules' own reading wins when they found one)
//   - the item name must be made of words that were said ("milk" can't become "Milk 3L")
//   - people must have been named in the sentence, and are matched to real housemates by sound and spelling;
//     unsure ones become "Did you mean…?"
//   - the day is worked out by the app from the words for it, never by the model
//   - a category the rules are sure of (said out loud, your own habit, a clear word) wins over the model's
//   - the model never decides on its own: phones without it, or when it fails, get the rules' answer
import { COST_CATEGORIES } from "../receipt/types";
import { COST_NAME_MAX, COST_NAME_MIN } from "../receipt/normalize";
import { isThing, NAME_OR_WORD } from "./everyday";
import { isFirstName, nameScore, nearlySame, readName, similarity } from "./names";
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

/** Words that say someone else paid, right after their name */
const PAYS = new Set(["paid", "pays", "pay", "bought", "buys", "got", "covered", "covers", "shouted", "treated"]);
/** Whose money it was: "on Liam's card" */
const OWNED = new Set(["card", "account", "money", "treat", "shout"]);
/** "split with X", "share it with X", "halves with X" (not "with both of them", which points back) */
const SPLIT_WITH = /\b(?:split|share|shared|sharing|halves|halve)\s+(?:it\s+|this\s+)?(?:with|between)\s+(?!both\b|them\b|the two\b|those\b)/;
/** Words that say the whole house shares it (not just "all" or "house": "all the groceries", "house cleaning") */
const HOUSE_WORDS =
  /\b(?:everyone|everybody|all of us|us all|we all|each of us|between us|housemates|roommates|flatmates|(?:for|with|between|among) (?:all|the (?:whole )?house))\b/;
const ME = /^(?:me|myself|i|us|we)$/;

/** The model's people -> member ids, with "Did you mean…?" for names that aren't surely anyone.
 *
 *  The small on-device model often adds housemates nobody mentioned ("gas $8.99 yesterday" came back as paid by
 *  Xawad and shared by the whole house). So it can only point at someone the sentence names: their own name, or a
 *  word that sounds like it standing where a person goes ("with Nuro", "paid by Nuro", "Nuro paid"). */
function peopleFrom(ai: AiReading, ctx: SpokenContext, sentence: string) {
  const said = words(sentence.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’‘`]/g, "'"));
  const saidText = said.join(" ");
  const me = ctx.meId;
  const others = ctx.members.filter((m) => m.id !== me);
  const everyone = ctx.members.map((m) => m.id);
  const guesses: NameGuess[] = [];
  const cap = (w: string) => (w ? w[0].toUpperCase() + w.slice(1) : w);
  const isMe = (n: string) => ME.test(n.trim().toLowerCase());

  /** Where the one who paid is said: "by Liam", "Liam paid", "Liam already paid", "on Liam's card" */
  const payerPlace = (i: number): boolean =>
    said[i - 1] === "by" ||
    PAYS.has(said[i + 1]) ||
    (PAYS.has(said[i + 2]) && !ME.test(said[i + 1]) && said[i + 1] !== "and") ||
    (/'s$/.test(said[i]) && OWNED.has(said[i + 1]));
  const isNamed = (w: string | undefined) => !!w && (ME.test(w) || others.some((m) => isFirstName(w, m.name) && !isThing(w)));
  /** Is this where a person goes? "for" is only maybe: it's as often a thing ("for petrol") */
  const personPlace = (i: number): "yes" | "maybe" | null => {
    if (["with", "between", "among", "amongst"].includes(said[i - 1]) || payerPlace(i)) return "yes";
    if (said[i - 1] === "for") return "maybe";
    // "Liam and Nuro", "me and Nuro", "Nuro and me"
    if (said[i - 1] === "and") return isNamed(said[i - 2]) ? "yes" : i >= 2 ? personPlace(i - 2) : null;
    if (said[i + 1] === "and" && isNamed(said[i + 2])) return "yes";
    return null;
  };

  const resolve = (name: string, role: NameGuess["role"]): string | null => {
    const n = String(name ?? "").trim();
    if (!n) return null;
    if (isMe(n)) return me;
    const places = said.map((_, i) => i).filter((i) => role !== "paidBy" || payerPlace(i));
    const ask = (word: string, options: string[]) => {
      const heard = cap(word.replace(/'s$/, ""));
      if (options.length && !guesses.some((g) => g.heard === heard && g.role === role)) guesses.push({ heard, role, options });
      return null;
    };
    const read = readName(n, others);
    const person = others.find((m) => m.id === read.id);
    if (person) {
      let unsure: string | null = null;
      for (const i of places) {
        const w = said[i];
        const place = personPlace(i);
        if (isFirstName(w, person.name)) {
          // A housemate called Rose or Bill: only where a person goes, not "rose 12 dollars"
          if (place || !(isThing(w) || NAME_OR_WORD.has(w.replace(/'s$/, "")))) return person.id;
          continue;
        }
        if (isThing(w)) continue;
        if (nearlySame(w, person.name)) return person.id;
        if (nameScore(w, person.name) < 0.7) continue;
        if (place === "yes") return person.id;
        if (place === "maybe") unsure = w;
      }
      return unsure ? ask(unsure, readName(unsure, others).suggestions.length ? readName(unsure, others).suggestions : [person.id]) : null;
    }
    // Written as heard, and not surely anyone: ask, if it really was said where a person goes
    const parts = words(n);
    for (const i of places) {
      const w = said[i];
      const place = personPlace(i);
      if (!place || isThing(w) || !parts.some((p) => p === w || similarity(p, w) >= 0.88)) continue;
      if (place === "maybe" && !read.close) continue;
      return ask(w, read.suggestions);
    }
    return null;
  };

  // Someone else paid only if the sentence says so ("paid by", "Liam bought it", "on Priya's card")
  const payerSaid = typeof ai.paidBy === "string" ? ai.paidBy : "";
  const paidBy = payerSaid ? resolve(payerSaid, "paidBy") : null;
  let split: string[] | null = null;
  if (ai.everyone && HOUSE_WORDS.test(saidText)) split = everyone;
  else if (Array.isArray(ai.sharedWith) && ai.sharedWith.length) {
    const ids = ai.sharedWith.map((n) => resolve(String(n), "split")).filter((id): id is string => !!id);
    split = [...new Set(ids)];
  }
  const payer = paidBy && paidBy !== me ? paidBy : null;
  // "split with Priya" when you paid: you and Priya (as the rules read it), even if the model left you out
  if (!payer && me && split?.length && !split.includes(me) && SPLIT_WITH.test(saidText)) split = [me, ...split];
  // "me and Anfal had lunch": you too
  if (me && split?.length && !split.includes(me) && /\b(?:me|i) and\b|\band (?:me|i)\b/.test(saidText)) split = [me, ...split];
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
