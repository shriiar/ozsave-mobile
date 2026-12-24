// Teaching voice a word on purpose (Profile > Your words). You say the word in three short sentences, and what
// the mic wrote in the word's place is what it should put right from then on.
//
// The word sits at the start or the end of each sentence, next to a word the mic knows well ("with", "paid"),
// so its place can be found however badly it was heard. Amounts are left out: the mic writes them many ways.
import { isThing } from "./everyday";
import { soundsAlike, tokens } from "./learned";

export type WordKind = "person" | "thing";

export type TeachLine = {
  before: string;
  after: string;
  /** The known word beside it, and what it's sometimes written as */
  beside: string[];
};

const LINES: Record<WordKind, TeachLine[]> = {
  person: [
    { before: "Split the milk with ", after: "", beside: ["with", "width"] },
    { before: "Lunch was paid by ", after: "", beside: ["by", "buy", "bye"] },
    { before: "", after: " paid for dinner", beside: ["paid", "pays", "pay"] },
  ],
  thing: [
    { before: "I bought ", after: "", beside: ["bought", "brought"] },
    { before: "I spent money on ", after: "", beside: ["on"] },
    { before: "", after: " was expensive", beside: ["was", "is"] },
  ],
};

export function teachLines(kind: WordKind): TeachLine[] {
  return LINES[kind];
}

/** Nothing but everyday words (or a scrap like "a"): never swap it for something else */
export function isEveryday(heard: string): boolean {
  const said = tokens(heard);
  return heard.replace(/[^\p{L}]/gu, "").length < 3 || said.every((t) => isThing(t.key));
}

/** How alike what was heard must sound: looser than for a typed fix, because the word is known */
const ALIKE = 0.5;

export type Take =
  /** It wrote the word */
  | { result: "right" }
  /** It wrote something else in its place, which can be put right from now on */
  | { result: "wrong"; heard: string }
  /** It wrote an everyday word (or another name): putting that right would spoil other sentences */
  | { result: "everyday"; heard: string }
  /** Nothing usable: say it again */
  | { result: "unclear" };

/** What the mic wrote in the word's place. `taken`: other names and words that must stay as they are. */
export function readTake(word: string, line: TeachLine, text: string, taken: string[] = []): Take {
  const said = tokens(text).filter((t) => !["um", "uh", "erm"].includes(t.key));
  const isBeside = (t: { key: string }) => line.beside.includes(t.key);
  let place: typeof said;
  if (line.before) {
    const at = said.findIndex(isBeside);
    if (at < 0) return { result: "unclear" };
    place = said.slice(at + 1);
  } else {
    const at = said.map(isBeside).lastIndexOf(true);
    if (at < 0) return { result: "unclear" };
    place = said.slice(0, at);
  }
  const want = tokens(word).map((t) => t.key).join(" ");
  const heard = place.map((t) => t.key).join(" ");
  if (!want || !heard) return { result: "unclear" };
  if (heard === want) return { result: "right" };
  if (place.length > want.split(" ").length + 2 || /\d/.test(heard)) return { result: "unclear" };
  if (soundsAlike(heard, want) < ALIKE) return { result: "unclear" };
  const keep = new Set(taken.map((t) => t.trim().toLowerCase()).filter((t) => t && t !== want));
  if (keep.has(heard) || isEveryday(heard)) return { result: "everyday", heard };
  return { result: "wrong", heard };
}
