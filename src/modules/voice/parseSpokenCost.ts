// src/modules/voice/parseSpokenCost.ts
//
// Turns one spoken (or typed) sentence into the Add cost form's fields, all on the phone:
//   "7-Eleven gas twenty dollars, private transport, split with Priya"
//     -> name "7-Eleven gas", amount 20, category private_transport, shared by me + Priya
//
// No AI: plain rules, the receipt scanner's shop and keyword lists, and the names you've used before
// (each with the category you usually give it). Clear pieces come out first (amount, date, people,
// category); the words left over become the name. Anything unsure is left for the form to ask about.
import { keywordCategory, storeInText, type StoreInfo } from "../receipt/localParser";
import { COST_NAME_MAX, COST_NAME_MIN } from "../receipt/normalize";
import { COST_CATEGORIES } from "../receipt/types";
import { isThing } from "./everyday";
import { isFirstName, nearlySame, readName, similarity } from "./names";

export { similarity };

/** One spoken cost is a short sentence; anything longer is cut so a huge paste can't freeze the phone */
export const MAX_SENTENCE = 300;

/** A lookup table with no inherited keys, so "constructor" or "toString" is never taken as a number word */
const table = <T,>(o: Record<string, T>): Record<string, T> => Object.assign(Object.create(null), o);

export type SpokenMember = { id: string; name: string };
/** A name used before, with the category usually given to it (GET /spending-pattern/names) */
export type SpokenHistoryName = { name: string; category: string; count: number };

export type SpokenContext = {
  /** "Now", so "yesterday" and "last Friday" have something to count back from */
  today: Date;
  meId: string | null;
  /** Everyone in the house, you included */
  members: SpokenMember[];
  history: SpokenHistoryName[];
};

export type NameGuess = {
  /** As heard, capitalised: "Nuro" */
  heard: string;
  /** Said as the one who paid, or as someone sharing it */
  role: "paidBy" | "split";
  options: string[];
};

export type SpokenCost = {
  name: string | null;
  amount: number | null;
  /** Set only when fairly sure; otherwise null and `categoryChoices` has the likely ones */
  category: string | null;
  categoryChoices: string[];
  /** YYYY-MM-DD; null = no day said (today) */
  date: string | null;
  /** Member ids who share it; null = no split said (just yours) */
  split: string[] | null;
  /** Member id; null = not said (you) */
  paidBy: string | null;
  /** Names said that aren't surely anyone in the house */
  unknownNames: string[];
  /** For each of those: who it might be, to offer as "Did you mean…?" (member ids, closest first) */
  nameGuesses: NameGuess[];
  /** Things to check, in plain words */
  notes: string[];
};

/* ---------- words ---------- */

const SMALL: Record<string, number> = table({
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
});
const TENS: Record<string, number> = table({ twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 });
const ORDINALS: Record<string, number> = table({
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17,
  eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30,
});
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS: Record<string, number> = table({
  january: 1, jan: 1, february: 2, feb: 2, march: 3, april: 4, apr: 4, may: 5, june: 6, jun: 6, july: 7, jul: 7,
  august: 8, aug: 8, september: 9, sept: 9, sep: 9, october: 10, oct: 10, november: 11, nov: 11, december: 12, dec: 12,
});
const MONTH_RE = "(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|apr|jun|jul|aug|sept|sep|oct|nov|dec)";

/** The category's name, as said out loud. Longer phrases first ("grocery shopping" before "shopping"). */
const CATEGORY_NAMES: [RegExp, string, string][] = [
  [/\b(?:grocery|food) shopping\b/, "groceries", "Groceries"],
  [/\bgroceries\b|\bgrocery\b/, "groceries", "Groceries"],
  [/\bprivate transport\b/, "private_transport", "Private transport"],
  [/\bpublic transport\b/, "transport", "Public transport"],
  [/\beating out\b/, "eating_out", "Eating out"],
  [/\bpersonal care\b/, "personal_care", "Personal care"],
  [/\butilities\b|\butility\b/, "utilities", "Utilities"],
  [/\brent\b/, "rent", "Rent"],
  [/\bshopping\b/, "shopping", "Shopping"],
  [/\bhealth\b/, "health", "Health"],
  [/\bentertainment\b/, "entertainment", "Entertainment"],
  [/\beducation\b/, "education", "Education"],
  [/\bsubscriptions?\b/, "subscriptions", "Subscription"],
  [/\binsurance\b/, "insurance", "Insurance"],
  [/\btravel\b|\bholidays?\b/, "travel", "Travel"],
  // "the other day" isn't a category: only "other" said as one
  [/\b(?:category|as|under|in)\s+other\b|\bother category\b/, "other", "Other"],
];

/** Everyday words that point to a category. Checked before the receipt scanner's (shouted) receipt words. */
const SPOKEN_WORDS: [RegExp, string][] = [
  [/\b(?:uber eats|menulog|doordash|takeaway|take away|lunch|dinner|breakfast|brunch|coffees?|cafe|restaurant|pizza|burgers?|kebab|sushi|maccas|snack pack)\b/, "eating_out"],
  [/\b(?:fuel|petrol|unleaded|diesel|parking|tolls?|car wash|rego|registration|mechanic|tyres?|car service|taxi|uber|didi|ola)\b/, "private_transport"],
  [/\b(?:train|bus|tram|ferry|opal|myki|go card|metro)\b/, "transport"],
  [/\b(?:electricity|power bill|gas bill|water bill|internet|wifi|nbn|phone bill)\b/, "utilities"],
  [/\b(?:doctor|gp|dentist|medicine|medicines|medication|medical|hospital|clinic|pharmacy|chemist|physio|prescription|vitamins|gym)\b/, "health"],
  [/\b(?:haircut|barber|hairdresser|salon|nails|toiletries)\b/, "personal_care"],
  [/\b(?:movies?|cinema|concert|tickets?|bowling|games?|pub|drinks)\b/, "entertainment"],
  [/\b(?:netflix|spotify|stan|disney|youtube premium|icloud|binge|kayo|apple music|prime video)\b/, "subscriptions"],
  [/\b(?:flights?|hotel|airbnb|accommodation)\b/, "travel"],
  [/\b(?:textbooks?|course|tuition|uni fees)\b/, "education"],
  [/\b(?:clothes|shoes|shirt|jeans|household|kmart|bunnings)\b/, "shopping"],
  [/\b(?:milk|bread|eggs|fruit|veggies|vegetables|meat|chicken)\b/, "groceries"],
];

/** Words that carry no meaning in a cost name ("I spent ... on ...") */
const FILLER = new Set([
  "i", "i've", "ive", "we", "took", "had", "grabbed", "went", "spent", "spend", "bought", "buy", "got", "get", "paid", "pay", "for", "at", "on", "from",
  "um", "uh", "umm", "er", "like", "so", "just", "it", "it's", "its", "was", "that", "worth", "of", "the", "a", "an",
  "some", "my", "to", "and", "category", "is", "as", "under", "dollars", "cents", "add", "cost", "station", "about",
  "around", "roughly", "total", "today", "okay", "ok", "please", "put", "in", "me",
]);

/* ---------- small helpers ---------- */

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const round2 = (n: number) => Math.round(n * 100) / 100;

/* ---------- 1. tidy the sentence ---------- */

function tidy(raw: string): string {
  let t = ` ${String(raw ?? "").toLowerCase()} `
    .replace(/[’‘`]/g, "'")
    .replace(/[“”"]/g, " ")
    .replace(/\s+/g, " ");
  // Shop names that look like numbers, before the numbers are read
  t = t.replace(/\b(?:7|seven)\s?(?:-|\/)?\s?(?:11|eleven)\b/g, "7-eleven");
  t = t.replace(/\b(?:bucks?|dollars?|aud)\b/g, "dollars");
  t = t.replace(/(\d),(\d{3})\b/g, "$1$2"); // 1,200 -> 1200
  // "twenty-five" -> "twenty five" (only between number words)
  t = t.replace(/\b([a-z]+)-([a-z]+)\b/g, (m, a, b) => ((a in TENS || a in SMALL) && (b in SMALL || b in TENS) ? `${a} ${b}` : m));
  // "the twelfth" -> "the 12th"
  t = t.replace(/\b(twenty|thirty)[\s-]+(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)\b/g, (_, tens, ord) => `${TENS[tens] + ORDINALS[ord]}th`);
  t = t.replace(new RegExp(`\\b(the\\s+)(${Object.keys(ORDINALS).join("|")})\\b`, "g"), (_, the, ord) => `${the}${ORDINALS[ord]}th`);
  t = t.replace(new RegExp(`\\b(${Object.keys(ORDINALS).join("|")})(\\s+of\\s+${MONTH_RE})\\b`, "g"), (_, ord, rest) => `${ORDINALS[ord]}th${rest}`);
  return numberWordsToDigits(t);
}

/* ---------- 2. number words -> digits ("four fifty" -> 4.5, "a hundred and twenty" -> 120) ---------- */

type IntRead = { value: number; next: number; state: string };

function readInt(toks: string[], i: number): IntRead | null {
  let total = 0;
  let cur = 0;
  let j = i;
  let state = "start";
  let any = false;
  while (j < toks.length) {
    const w = toks[j];
    if (w === "a" && state === "start" && (toks[j + 1] === "hundred" || toks[j + 1] === "thousand")) {
      cur = 1;
      state = "unit";
      j++;
      any = true;
      continue;
    }
    if (w === "and" && (state === "hundred" || state === "thousand") && (toks[j + 1] in SMALL || toks[j + 1] in TENS)) {
      j++;
      continue;
    }
    const open = state === "start" || state === "hundred" || state === "thousand";
    if (w in SMALL) {
      if (open) cur += SMALL[w];
      else if (state === "tens" && SMALL[w] > 0 && SMALL[w] < 10) cur += SMALL[w];
      else break;
      state = "unit";
    } else if (w in TENS) {
      if (!open) break;
      cur += TENS[w];
      state = "tens";
    } else if (w === "hundred") {
      if (state !== "unit" && state !== "tens") break;
      cur *= 100;
      state = "hundred";
    } else if (w === "thousand") {
      if (state === "start" || state === "thousand") break;
      total += (cur || 1) * 1000;
      cur = 0;
      state = "thousand";
    } else break;
    any = true;
    j++;
  }
  return any ? { value: total + cur, next: j, state } : null;
}

function numberWordsToDigits(text: string): string {
  // Keep punctuation as its own token so "fifty," still reads
  const toks = text.replace(/([,.;!?])(\s|$)/g, " $1 ").split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let i = 0;
  while (i < toks.length) {
    const r = readInt(toks, i);
    if (!r) {
      out.push(toks[i]);
      i++;
      continue;
    }
    let value = r.value;
    let j = r.next;
    if (toks[j] === "point") {
      // "ten point five", "four point nine five"
      let digits = "";
      let k = j + 1;
      while (k < toks.length && (toks[k] === "oh" || (toks[k] in SMALL && SMALL[toks[k]] < 10))) {
        digits += toks[k] === "oh" ? "0" : String(SMALL[toks[k]]);
        k++;
      }
      if (digits) {
        value = Number(`${value}.${digits}`);
        j = k;
      }
    } else if (value < 1000 && (r.state === "unit" || r.state === "tens")) {
      // Money said like a price: "four fifty" = 4.50, "twelve ninety nine" = 12.99, "four oh five" = 4.05
      if (toks[j] === "oh" && toks[j + 1] in SMALL && SMALL[toks[j + 1]] < 10) {
        value += SMALL[toks[j + 1]] / 100;
        j += 2;
      } else {
        const cents = readInt(toks, j);
        if (cents && cents.value >= 10 && cents.value <= 99 && cents.state !== "hundred" && cents.state !== "thousand") {
          value += cents.value / 100;
          j = cents.next;
        }
      }
    }
    out.push(String(round2(value)));
    i = j;
  }
  return ` ${out.join(" ")} `.replace(/ ([,.;!?])/g, "$1");
}

/* ---------- 3. amount ---------- */

type Span = { start: number; end: number };

/** "$20", "20 dollars", "50 cents": said as money */
function findMoney(t: string): { amount: number | null; spans: Span[]; notes: string[] } {
  const found: { value: number; span: Span }[] = [];
  const res = [
    // $20, $4.50, $4 and 50 cents
    /\$\s?(\d+(?:\.\d{1,2})?)(?:\s+(?:and\s+)?(\d{1,2})\s*cents)?/g,
    // 20 dollars, 4 dollars 50, 4 dollars and 50 cents
    /\b(\d+(?:\.\d{1,2})?)\s*dollars(?:\s+(?:and\s+)?(\d{2}|\d{1,2}(?=\s*cents))(?:\s*cents)?)?/g,
  ];
  for (const re of res) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(t))) {
      // Not the end of a longer number: "0.001 dollars" isn't 1 dollar
      if (/[\d.,]/.test(t[m.index - 1] ?? "")) continue;
      const span = { start: m.index, end: m.index + m[0].length };
      if (found.some((f) => span.start < f.span.end && f.span.start < span.end)) continue;
      found.push({ value: round2(Number(m[1]) + (m[2] ? Number(m[2]) / 100 : 0)), span });
    }
  }
  // 50 cents
  for (const m of t.matchAll(/\b(\d{1,2})\s*cents\b/g)) {
    if (/[\d.,]/.test(t[m.index! - 1] ?? "")) continue;
    const span = { start: m.index!, end: m.index! + m[0].length };
    if (found.some((f) => span.start < f.span.end && f.span.start < span.end)) continue;
    found.push({ value: Number(m[1]) / 100, span });
  }
  found.sort((a, b) => a.span.start - b.span.start);
  const usable = found.filter((f) => f.value >= 0.01 && f.value <= 100000);
  if (usable.length) {
    const distinct = [...new Set(usable.map((f) => f.value))];
    const notes =
      distinct.length > 1
        ? [`I heard more than one amount (${distinct.map(money).join(" and ")}), so I used ${money(distinct[0])}.`]
        : [];
    return { amount: usable[0].value, spans: found.map((f) => f.span), notes };
  }
  return { amount: null, spans: [], notes: [] };
}

/** No "$" or "dollars": a plain number, if one looks like a price. Run once days are taken out. */
function findPlainNumber(t: string): { amount: number | null; spans: Span[]; notes: string[] } {
  const bare: { value: number; span: Span }[] = [];
  for (const m of t.matchAll(/\d+(?:\.\d{1,2})?/g)) {
    const start = m.index!;
    const end = start + m[0].length;
    const before = t.slice(0, start);
    const after = t.slice(end);
    if (/[\w.$-]$/.test(before) || /^[\w%-]/.test(after) || /^\.\d/.test(after)) continue; // inside a word: u91, 7-eleven, 12th
    const prevWord = before.trim().split(/\s+/).pop() ?? "";
    const nextWord = after.trim().split(/[\s,.;!?]+/)[0] ?? "";
    if (["u", "e", "premium", "unleaded", "number", "the", "pump"].includes(prevWord)) continue;
    if (/^(unleaded|octane|days?|weeks?|months?|am|pm|percent|km|kms|litres?|liters?|l|kg|grams?|minutes?|hours?|of|people|ways)$/.test(nextWord)) continue;
    const value = Number(m[0]);
    // "2 coffees": a small whole number before a word is how many, not the price
    if (Number.isInteger(value) && value <= 12 && /^[a-z]+$/.test(nextWord) && !FOLLOW_OK.has(nextWord)) continue;
    if (value < 0.01 || value > 100000) continue;
    bare.push({ value, span: { start, end } });
  }
  if (!bare.length) return { amount: null, spans: [], notes: [] };
  const pick = bare[bare.length - 1];
  const notes = bare.length > 1 ? [`I heard more than one number, so I used ${money(pick.value)}.`] : [];
  return { amount: pick.value, spans: [pick.span], notes };
}

/** Words that can follow a price ("20 for fuel", "15 split with Liam") */
const FOLLOW_OK = new Set([
  "for", "at", "on", "from", "split", "shared", "share", "yesterday", "today", "and", "with", "paid", "category",
  "in", "to", "last", "this", "it", "the", "a", "an", "private", "public", "eating", "groceries", "shopping", "health",
  "entertainment", "education", "rent", "utilities", "travel", "insurance", "subscription", "personal", "fuel", "petrol",
]);

const money = (n: number) => `$${n.toFixed(2)}`;

/* ---------- 4. date ---------- */

function findDate(t: string, today: Date): { date: string | null; spans: Span[] } {
  const spanOf = (m: RegExpMatchArray) => [{ start: m.index!, end: m.index! + m[0].length }];
  const notFuture = (d: Date) => (d.getTime() > today.getTime() ? null : d);
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  let m = t.match(/\b(?:on\s+)?(?:the\s+)?day before yesterday\b/);
  if (m) return { date: ymd(addDays(base, -2)), spans: spanOf(m) };
  m = t.match(/\b(?:on\s+)?yesterday(?:\s+(?:morning|afternoon|evening|night))?\b|\blast night\b/);
  if (m) return { date: ymd(addDays(base, -1)), spans: spanOf(m) };
  m = t.match(/\b(\d{1,2}) days? ago\b/);
  if (m && +m[1] <= 366) return { date: ymd(addDays(base, -Number(m[1]))), spans: spanOf(m) };
  m = t.match(/\b(?:today|tonight|this (?:morning|afternoon|evening))\b/);
  if (m) return { date: ymd(base), spans: spanOf(m) };

  // last Friday / on Friday / Friday
  m = t.match(/\b(last|on|this past|past)?\s*(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
  if (m) {
    const want = WEEKDAYS.indexOf(m[2]);
    let back = (base.getDay() - want + 7) % 7;
    if (back === 0 && m[1] && m[1] !== "on") back = 7; // "last Sunday" said on a Sunday
    return { date: ymd(addDays(base, -back)), spans: spanOf(m) };
  }

  // 12th of December / 12 December / December 12th
  const dayMonth = t.match(new RegExp(`\\b(?:on\\s+)?(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE}\\b`));
  const monthDay = t.match(new RegExp(`\\b(?:on\\s+)?${MONTH_RE}\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\b`));
  const dm = dayMonth
    ? { day: +dayMonth[1], month: MONTHS[dayMonth[2]], m: dayMonth }
    : monthDay
      ? { day: +monthDay[2], month: MONTHS[monthDay[1]], m: monthDay }
      : null;
  if (dm && dm.day >= 1 && dm.day <= 31) {
    let d = new Date(base.getFullYear(), dm.month - 1, dm.day);
    if (d.getMonth() === dm.month - 1) {
      if (!notFuture(d)) d = new Date(base.getFullYear() - 1, dm.month - 1, dm.day);
      return { date: ymd(d), spans: spanOf(dm.m) };
    }
  }

  // on the 12th (this month, or last month if that's still to come)
  m = t.match(/\b(?:on\s+)?the\s+(\d{1,2})(?:st|nd|rd|th)\b/);
  if (m && +m[1] >= 1 && +m[1] <= 31) {
    const day = +m[1];
    let d = new Date(base.getFullYear(), base.getMonth(), day);
    if (d.getMonth() !== base.getMonth() || !notFuture(d)) d = new Date(base.getFullYear(), base.getMonth() - 1, day);
    if (d.getDate() === day) return { date: ymd(d), spans: spanOf(m) };
  }
  return { date: null, spans: [] };
}

/* ---------- 5. people ---------- */

/** "paid by card" isn't someone called Card */
const PAY_WITH = new Set(["card", "cash", "credit", "debit", "eftpos", "bank", "transfer", "phone", "paypal", "apple", "google", "visa", "mastercard"]);
const STOP_AFTER_NAME = new Set(["and", "&", ",", "me", "us"]);
/** Pointing back at the people already named: "share with both of them" */
const BACK_REFERENCE = /^(?:both of (?:them|us)|them both|both|them|the two of (?:them|us)|those two|the both of them)\b/;

function findPeople(
  t: string,
  ctx: SpokenContext
): { split: string[] | null; paidBy: string | null; unknownNames: string[]; guesses: NameGuess[]; spans: Span[] } {
  const spans: Span[] = [];
  const unknownNames: string[] = [];
  const guesses: NameGuess[] = [];
  const cap = (w: string) => w[0].toUpperCase() + w.slice(1);
  const me = ctx.meId;
  const others = ctx.members.filter((m) => m.id !== me);
  const everyone = ctx.members.map((m) => m.id);
  if (!others.length) return { split: null, paidBy: null, unknownNames, guesses, spans }; // no one to split with

  /** A spoken word that is surely someone in the house (first name, a close mishearing, or "me") */
  const who = (word: string, afterFor = false): string | null => {
    const w = word.replace(/'s$/, "");
    if (["me", "myself", "i"].includes(w)) return me;
    if (w.length < 2) return null;
    const { id } = readName(w, others);
    const name = others.find((m) => m.id === id)?.name ?? "";
    if (!id || isFirstName(w, name)) return id;
    // "for petrol", "with lime": a thing that only sounds like someone. After "for" it's as often a thing, so a
    // rough match is asked about instead.
    return isThing(w) || (afterFor && !nearlySame(w, name)) ? null : id;
  };
  /** A word in a name's place that isn't surely anyone: who it might be ("Nuro" -> Nirob) */
  const guess = (word: string, role: NameGuess["role"], onlyIfClose = false, surelyPerson = false): boolean => {
    const w = word.replace(/'s$/, "");
    if (w.length < 2 || FILLER.has(w) || PAY_WITH.has(w) || !/^[a-z']+$/.test(w)) return false;
    const read = readName(w, others);
    // "split with bin" is most likely Ben misheard, so ask; anywhere else a thing is a thing
    if (isThing(w) && !(surelyPerson && read.close) && !(surelyPerson && read.id)) return false;
    // After "and", a word may just be the next thing ("with Liam and chips"): only when it sounds like someone
    if (onlyIfClose && !read.close) return false;
    const options = read.suggestions.length ? read.suggestions : read.id ? [read.id] : [];
    if (!options.length) return false;
    unknownNames.push(cap(w));
    guesses.push({ heard: cap(w), role, options });
    return true;
  };

  let split: string[] | null = null;
  let paidBy: string | null = null;

  // Paid by someone else: "Liam paid", "paid by Liam"
  let m = t.match(/\bpaid by ([a-z']+)/);
  if (m && who(m[1])) {
    paidBy = who(m[1]);
    spans.push({ start: m.index!, end: m.index! + m[0].length });
  } else if (m && guess(m[1], "paidBy", false, true)) {
    spans.push({ start: m.index!, end: m.index! + m[0].length });
  } else {
    for (const pm of t.matchAll(/\b([a-z']+) (?:paid|bought it|got it|covered it)\b/g)) {
      const id = who(pm[1]);
      if (id) {
        paidBy = id;
        spans.push({ start: pm.index!, end: pm.index! + pm[0].length });
        break;
      }
    }
  }

  // Everyone: "split with everyone", "for the house", "shared between all of us"
  m = t.match(/\b(?:(?:split|shared?|splitting|halves)\s+)?(?:it\s+)?(?:with|between|among(?:st)?|for)\s+(?:everyone|everybody|all of us|all|the (?:whole )?house|the housemates|all the housemates)\b/);
  if (m) {
    split = everyone;
    spans.push({ start: m.index!, end: m.index! + m[0].length });
  } else {
    /** Read a list of names from token `toks[0]` on: "Priya and Liam", "Nuro and me", "both of them" */
    const readList = (toks: string[], firstIsName: boolean, strict: boolean) => {
      const ids: string[] = [];
      const unknown: string[] = [];
      let used = 0;
      // "both of them", "them both", "the two of them", "both of us": the people already named
      const back = toks.slice(0, 4).join(" ").match(BACK_REFERENCE);
      if (back) {
        used = back[0].split(/\s+/).length;
        return { ids, unknown, used, back: /\bus\b/.test(back[0]) ? "us" : "them" } as const;
      }
      for (let k = 0; k < toks.length; k++) {
        const raw = toks[k];
        const word = raw.replace(/[,.;!?]+$/, "");
        if (STOP_AFTER_NAME.has(word) && (word !== "me" || k > 0)) {
          if (word === "me" || word === "us") ids.push(me ?? "");
          used = k + 1;
          if (raw !== word) break;
          continue;
        }
        const id = who(word, strict);
        if (id) ids.push(id);
        // "split with Tom", "with Priya and Nuro": a name's place, but not surely anyone
        else if ((k === 0 && firstIsName) || (k > 0 && STOP_AFTER_NAME.has(toks[k - 1]?.replace(/[,.;!?]+$/, "")))) {
          if (!guess(word, "split", strict || k > 0, k === 0 && firstIsName && !strict)) break;
          unknown.push(word);
        } else break;
        used = k + 1;
        if (raw !== word) break; // a comma ends the list
      }
      return { ids: ids.filter(Boolean), unknown, used, back: null };
    };

    // "for Liam and Priya": it's for them (you too only if you say "me" or "us"). "For milk" isn't anyone.
    let forIds: string[] = [];
    for (const f of t.matchAll(/\bfor\s+/g)) {
      const toks = t.slice(f.index! + f[0].length).split(/\s+/);
      const r = readList(toks, true, true);
      if (!r.ids.length && !r.unknown.length) continue;
      forIds = r.ids;
      spans.push({ start: f.index!, end: f.index! + f[0].length + toks.slice(0, r.used).join(" ").length });
      break;
    }

    // Names: "split with Priya", "shared between Liam and me", "with Priya and Liam"
    const cue = /\b(?:(split|shared?|splitting|halves)\s+)?(?:it\s+)?(with|between|among(?:st)?)\s+/g;
    let c: RegExpExecArray | null;
    while ((c = cue.exec(t))) {
      const toks = t.slice(c.index + c[0].length).split(/\s+/);
      const r = readList(toks, !!c[1], false);
      if (r.back) {
        // "for Liam and Priya, share with both of them"
        if (!forIds.length) continue;
        split = [...new Set([...(r.back === "us" ? [me ?? ""] : []), ...forIds])].filter(Boolean);
      } else {
        const said = r.ids;
        if (!said.length && !r.unknown.length) continue; // "coffee with milk": not about people
        split = [...new Set([...(c[2] === "with" || said.includes(me ?? "") ? [me ?? ""] : []), ...said])].filter(Boolean);
      }
      spans.push({ start: c.index, end: c.index + c[0].length + toks.slice(0, r.used).join(" ").length });
      break;
    }
    if (!split && forIds.length) split = [...new Set(forIds)];
    // "split it" / "shared" with no names: everyone
    if (!split) {
      const s = t.match(/\b(?:split(?: it)?(?: evenly| equally)?|shared|halves|house cost)\b/);
      if (s) {
        split = everyone;
        spans.push({ start: s.index!, end: s.index! + s[0].length });
      }
    }
  }
  if (split && split.length < 2) split = null; // only you: not a split
  // Someone else paid for the house
  if (paidBy && paidBy !== me && !split) split = everyone;
  return { split, paidBy, unknownNames, guesses, spans };
}

/* ---------- 6. category ---------- */

type Scores = Map<string, number>;
const bump = (s: Scores, category: string, score: number) => s.set(category, Math.max(s.get(category) ?? 0, score));

function historyMatch(itemText: string, history: SpokenHistoryName[]): { entry: SpokenHistoryName; score: number } | null {
  const said = plain(itemText);
  if (said.length < 3) return null;
  let best: { entry: SpokenHistoryName; score: number } | null = null;
  for (const h of history) {
    const name = plain(h.name);
    if (name.length < 3) continue;
    let score = 0;
    if (name === said) score = 90;
    else if (said.includes(name) || name.includes(said)) score = 80;
    else if (similarity(said, name) >= 0.9) score = 75;
    if (score && (!best || score > best.score || (score === best.score && h.count > best.entry.count))) best = { entry: h, score };
  }
  return best;
}

/* ---------- the parser ---------- */

export function parseSpokenCost(sentence: string, ctx: SpokenContext): SpokenCost {
  // Only what the server could have sent: a real category and a usable name
  ctx = {
    ...ctx,
    history: (ctx.history ?? []).filter(
      (h) => h && typeof h.name === "string" && h.name.trim().length >= COST_NAME_MIN && (COST_CATEGORIES as readonly string[]).includes(h.category)
    ),
  };
  const t = tidy(String(sentence ?? "").slice(0, MAX_SENTENCE));
  const notes: string[] = [];

  // Money first, then days on what's left, then a plain number (so "15 dollars on the 12th" reads both)
  const blank = (text: string, spans: Span[]) =>
    spans.reduce((acc, sp) => acc.slice(0, sp.start) + " ".repeat(sp.end - sp.start) + acc.slice(sp.end), text);
  const said = findMoney(t);
  const date = findDate(blank(t, said.spans), ctx.today);
  const amount = said.amount !== null ? said : findPlainNumber(blank(t, date.spans));
  notes.push(...amount.notes);
  const people = findPeople(t, ctx);

  // What's left once the clear pieces are taken out
  let rest = t;
  for (const s of [...amount.spans, ...date.spans, ...people.spans].sort((a, b) => b.start - a.start)) {
    rest = rest.slice(0, s.start) + " | " + rest.slice(s.end);
  }

  // A category said by name ("private transport") is taken as is, and isn't part of the name
  const scores: Scores = new Map();
  let spokenLabel: string | null = null;
  /** "category groceries" / "as groceries": said as the category, not as what was bought */
  let labelCued = false;
  for (const [re, category, label] of CATEGORY_NAMES) {
    const m = rest.match(re);
    if (!m) continue;
    bump(scores, category, 100);
    spokenLabel = label;
    labelCued = /\b(?:category|as|under|in)\s*(?:is\s*)?$/.test(rest.slice(0, m.index!).replace(/[|\s]+$/, " ").trimEnd() + " ");
    rest = rest.slice(0, m.index!) + " | " + rest.slice(m.index! + m[0].length);
    break;
  }

  // A named shop ("Coles") is part of the name; a kind of place ("cafe", "pharmacy") only hints the category
  const found = storeInText(rest);
  const store: StoreInfo | null = found?.name ? found : null;
  const placeCategory = found && !found.name ? found.category : null;
  const words = rest
    .replace(/[|,.;!?]/g, " ")
    .split(/\s+/)
    // Numbers left over (a price out of range, a second amount) aren't part of a name
    .filter((w) => w && !FILLER.has(w) && !/^[\d.,$+-]+$/.test(w));
  const itemText = words.join(" ");

  // The shop's own words come off the item: "7-eleven gas" -> store 7-Eleven + "gas"
  const bare = (w: string) => w.replace(/'/g, "");
  const storeWords = new Set(store?.name ? store.name.toLowerCase().split(/[\s-]+/).map(bare) : []);
  const isStoreWord = (w: string) => storeWords.has(bare(w)) || w === "7-eleven" || !!storeInText(w);
  const itemOnly = store ? words.filter((w) => !isStoreWord(w)).join(" ") : itemText;

  // Your own habit first: a name you've used before, with the category you usually give it
  const past = historyMatch(itemText, ctx.history);
  if (past) bump(scores, past.entry.category, past.score);

  // Gas: fuel at a servo or with a car, the gas bill otherwise
  const servo = store?.category === "private_transport";
  const gas = /\bgas\b/.test(itemText);
  const carWords = /\b(?:station|tank|car|fill(?:ed)? up|servo)\b/.test(t);
  if (gas && (servo || carWords)) bump(scores, "private_transport", 85);
  else if (gas && !store) {
    bump(scores, "private_transport", 60);
    bump(scores, "utilities", 55);
  }

  // Words for the thing bought, then the shop
  const spoken = SPOKEN_WORDS.find(([re]) => re.test(itemOnly))?.[1] ?? null;
  const keyword = spoken ?? placeCategory ?? (itemOnly ? keywordCategory(itemOnly) : null);
  if (store && keyword) {
    // At a servo, anything that isn't fuel is snacks and drinks; at a supermarket, food words stay groceries
    if (servo && keyword !== "private_transport") bump(scores, keyword === "eating_out" ? "eating_out" : "groceries", 80);
    else if (store.category === "groceries" && (keyword === "eating_out" || keyword === "shopping")) bump(scores, "groceries", 80);
    else if (store.category === "eating_out" && keyword === "groceries") bump(scores, "eating_out", 80);
    else bump(scores, keyword, 80);
  } else if (store) bump(scores, store.category, 78);
  else if (keyword) bump(scores, keyword, 72);

  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  const [top, second] = ranked;
  const sure = !!top && top[1] >= 70 && (!second || second[1] <= top[1] - 10);
  const category = sure ? top[0] : null;
  const categoryChoices = sure ? [] : likelyCategories(ranked.map(([c]) => c), ctx.history);

  // The name: your own words. A name used before only lends its spelling when it's the very same name
  // ("coles" -> "Coles"), never a longer one ("milk" must not become "Milk 3L" from an old receipt).
  const samePast = past && past.score >= 90;
  let name: string | null;
  if (samePast) name = past.entry.name;
  else if (store?.name) {
    // "Coles groceries": a one-word category said after the shop reads as what was bought
    const what = itemOnly || (spokenLabel && !labelCued && !spokenLabel.includes(" ") ? spokenLabel.toLowerCase() : "");
    name = what ? `${store.name} ${what}` : store.category === "private_transport" ? `${store.name} fuel` : store.name;
  }
  else if (itemText) name = itemText[0].toUpperCase() + itemText.slice(1);
  else name = spokenLabel;
  if (name && !samePast) name = keepCapitals(name, String(sentence ?? ""));
  name = name ? fitName(name) : null;
  if (amount.amount === null) notes.unshift("I didn’t catch an amount.");

  return {
    name,
    amount: amount.amount,
    category,
    categoryChoices,
    date: date.date,
    split: people.split,
    paidBy: people.paidBy,
    unknownNames: people.unknownNames,
    nameGuesses: people.guesses,
    notes,
  };
}

/** Up to 3 to offer: what the sentence pointed to, then what you log most, then common ones */
function likelyCategories(fromSentence: string[], history: SpokenHistoryName[]): string[] {
  const byUse = new Map<string, number>();
  for (const h of history) byUse.set(h.category, (byUse.get(h.category) ?? 0) + h.count);
  const habits = [...byUse.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  const out: string[] = [];
  for (const c of [...fromSentence, ...habits, "groceries", "eating_out", "shopping", "private_transport"]) {
    if (c !== "other" && !out.includes(c)) out.push(c);
    if (out.length === 3) break;
  }
  return out;
}

/** Words the person wrote with a capital ("the Thai place", "Hungry Jack's") keep it; the first word of the
 *  sentence doesn't count, since the keyboard capitalises that by itself */
function keepCapitals(name: string, sentence: string): string {
  const capitals = new Map<string, string>();
  sentence
    .split(/\s+/)
    .slice(1)
    .map((w) => w.replace(/^[^\p{L}\d]+|[^\p{L}\d']+$/gu, ""))
    .filter((w) => /^\p{Lu}/u.test(w))
    .forEach((w) => capitals.set(w.toLowerCase(), w));
  return name
    .split(" ")
    .map((w, i) => (i > 0 && capitals.get(w) ? capitals.get(w)! : w))
    .join(" ");
}

/** 3–20 characters, cut at a word when it can be */
function fitName(raw: string): string | null {
  let name = raw.replace(/\s+/g, " ").trim();
  if (name.length > COST_NAME_MAX) {
    const cut = name.slice(0, COST_NAME_MAX + 1);
    const space = cut.lastIndexOf(" ");
    name = (space >= 8 ? cut.slice(0, space) : name.slice(0, COST_NAME_MAX)).trim();
  }
  return name.length >= COST_NAME_MIN ? name : null;
}

/** A day said on its own ("yesterday", "last friday", "on the 12th") as YYYY-MM-DD, or null */
export function readDate(phrase: string, today: Date): string | null {
  if (!phrase || !phrase.trim()) return null;
  return findDate(tidy(String(phrase).slice(0, 80)), today).date;
}

/** Every number in the sentence, number words included ("eight fifty" -> 8.5, "$8.50" -> 8.5) */
export function numbersSaid(sentence: string): number[] {
  const t = tidy(String(sentence ?? "").slice(0, MAX_SENTENCE));
  return (t.match(/\d+(?:\.\d{1,2})?/g) ?? []).map(Number);
}
