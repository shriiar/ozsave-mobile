// src/modules/siri/spokenBill.ts
// "Netflix 18.99 monthly", "rent 520 every week starting Friday", "electricity $129.99 due on the 5th":
// the Add bill card filled in from one sentence (what was said to "Add a bill in OzSave"). How often it
// repeats is taken out first, then the same on-phone understanding as a spoken cost reads the rest.
import { parseSpokenCost } from "../voice/parseSpokenCost";

export type Frequency = "weekly" | "monthly" | "yearly";

export type SpokenBill = {
  name: string;
  amount: number | null;
  category: string;
  /** YYYY-MM-DD: the day said, moved on to the next time it's due; today when no day was said */
  startDate: string;
  frequency: Frequency;
};

const HOW_OFTEN: { frequency: Frequency; words: RegExp }[] = [
  { frequency: "weekly", words: /\b(weekly|(every|each|a|per|one) week)\b/i },
  { frequency: "yearly", words: /\b(yearly|annually|annual|per annum|(every|each|a|per|one) year)\b/i },
  { frequency: "monthly", words: /\b(monthly|(every|each|a|per|one) month)\b/i },
];

/** "every three months", "fortnightly", "quarterly": not a choice on the form (it stays monthly), and not part of the name */
const OTHER_EVERY = /\b((every|each)\s+(\d+|two|three|four|five|six|other)\s+(weeks?|months?|years?)|fortnightly|(every|each|a|per)\s+fortnight|quarterly)\b/gi;

/** Words about the bill itself, not its name: "due on the 5th", "starting Friday", "my phone bill" */
const FILLER = /\b(bills?|due|starting|starts|start|beginning|repeating|recurring|every|my|pay|paying)\b/gi;

/** "on the 5th", "the 31st", "on the first": a day of the month (spoken costs only look back, bills look ahead) */
const ORDINAL_WORDS: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  fifteenth: 15, twentieth: 20, thirtieth: 30,
};
const DAY_OF_MONTH = new RegExp(
  `\\b(?:on\\s+)?(?:the\\s+)?(?:(\\d{1,2})(?:st|nd|rd|th)|(${Object.keys(ORDINAL_WORDS).join("|")}))\\b(?:\\s+of\\s+(?:the\\s+|every\\s+|each\\s+)?month)?`,
  "i"
);

/** Not part of a bill's name: amounts, days and the little words around them */
const NOT_NAME = new Set(
  (
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen " +
    "eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand grand k point and " +
    "dollar dollars bucks buck cents cent aud today tomorrow yesterday tonight on the next this coming " +
    "monday tuesday wednesday thursday friday saturday sunday week month year at for of a an to is it's its per " +
    "from in with about around roughly costs cost paid which that it"
  ).split(" ")
);

const MAX_NAME = 20; // the bill form's limit

function ymd(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function fromYmd(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** A bill's day is the next one: "the 5th" said on the 21st is next month's 5th, "Friday" is the coming one */
function nextDue(date: string, frequency: Frequency, today: string) {
  let d = fromYmd(date);
  for (let i = 0; ymd(d) < today && i < 60; i++) {
    if (frequency === "weekly") d.setDate(d.getDate() + 7);
    else {
      const day = fromYmd(date).getDate();
      d = new Date(d.getFullYear(), d.getMonth() + 1, 1);
      d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    }
  }
  return ymd(d);
}

/** "Phone plan every" → "Phone plan"; long names cut at a word, within the form's 20 characters */
function tidyName(name: string) {
  let n = name.replace(/\s+/g, " ").trim();
  if (n.length > MAX_NAME) {
    const cut = n.slice(0, MAX_NAME + 1).lastIndexOf(" ");
    n = (cut > 2 ? n.slice(0, cut) : n.slice(0, MAX_NAME)).trim();
  }
  return n ? n[0].toUpperCase() + n.slice(1) : "";
}

/** The run of plain words that names the bill ("car insurance 1200" → "car insurance"): the one holding the
 * name the cost reader found, else the longest. Spoken costs drop words like "insurance" from the name, but
 * on a bill they're the name. */
function nameFromWords(text: string, guess: string) {
  const runs: string[][] = [[]];
  for (const raw of text.split(/\s+/)) {
    const w = raw.replace(/[.,!?]+$/, "");
    const plain = /^[a-z][a-z'&-]*$/i.test(w) && !NOT_NAME.has(w.toLowerCase());
    if (plain) runs[runs.length - 1].push(w);
    else if (runs[runs.length - 1].length) runs.push([]);
  }
  const words = runs.filter((r) => r.length);
  if (!words.length) return guess;
  const first = guess.split(" ")[0]?.toLowerCase();
  const withGuess = words.find((r) => r.some((w) => w.toLowerCase() === first));
  const best = withGuess ?? words.reduce((a, b) => (b.length > a.length ? b : a));
  return best.join(" ");
}

export function parseSpokenBill(sentence: string, now = new Date()): SpokenBill {
  let text = sentence.trim().replace(OTHER_EVERY, " ");
  let frequency: Frequency = "monthly";
  for (const h of HOW_OFTEN) {
    if (h.words.test(text)) {
      frequency = h.frequency;
      text = text.replace(h.words, " ");
      break;
    }
  }
  text = text.replace(FILLER, " ");
  const today = ymd(now);
  // "on the 5th": the next 5th (this month's if it's still to come)
  let dayOfMonth: string | null = null;
  const dm = DAY_OF_MONTH.exec(text);
  if (dm) {
    const day = dm[1] ? Number(dm[1]) : ORDINAL_WORDS[dm[2].toLowerCase()];
    if (day >= 1 && day <= 31) {
      const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      dayOfMonth = nextDue(ymd(new Date(now.getFullYear(), now.getMonth(), Math.min(day, last))), "monthly", today);
      text = text.replace(dm[0], " ");
    }
  }
  text = text.replace(/\s+/g, " ").trim();
  const heard = parseSpokenCost(text, { today: now, meId: null, members: [], history: [] });
  const said = dayOfMonth ?? (heard.date ? nextDue(heard.date, frequency, today) : today);
  return {
    name: tidyName(nameFromWords(text, heard.name ?? "")),
    amount: heard.amount,
    category: heard.category ?? "",
    startDate: said,
    frequency,
  };
}
