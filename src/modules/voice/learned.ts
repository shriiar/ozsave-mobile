// What voice has learned from this person's corrections, kept on the phone (voiceStore.ts saves it).
//
// When the words it heard are fixed (typed over in the panel, a "Who's …?" chip, the item's name changed before
// saving), the heard words and the meant ones become a pair: "nuro" → "Nirob", "kohls" → "Coles". Next time the
// heard words are replaced before the sentence is read, and the meant words also train the speech engine
// (useListen: contextual strings, and the trained engine's vocabulary).
//
// Only fixes that sound alike are learned: changing "lunch" to "dinner" is changing your mind, not a mishearing.
// Numbers are never learned (an amount you change is a fact, not a sound). Undoing a fix forgets it.
import { similarity, soundKey } from "./names";

export type Learned = {
  /** What the speech engine wrote, lower case: "nuro", "andal ib" */
  heard: string;
  /** What was meant, as typed: "Nirob" */
  meant: string;
  /** How many times this fix was made */
  count: number;
  /** When it was last made (ms) */
  at: number;
};

export type Pair = { heard: string; meant: string };

/** The most fixes kept; the oldest go first */
export const MAX_LEARNED = 200;
/** A fix this big is a rewrite, not a mishearing */
const MAX_SPAN = 3;
/** How alike a fix must sound to be learned */
const ALIKE = 0.65;

const norm = (w: string) =>
  w
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}']+$/gu, "")
    .replace(/'+$/, "");

type Token = { raw: string; key: string };

export function tokens(text: string): Token[] {
  return String(text ?? "")
    .split(/\s+/)
    .map((raw) => ({ raw: raw.replace(/^[^\p{L}\p{N}$]+|[^\p{L}\p{N}']+$/gu, ""), key: norm(raw) }))
    .filter((t) => t.key);
}

/** How alike two bits of speech sound, 0–1 */
export function soundsAlike(a: string, b: string): number {
  const x = a.toLowerCase().replace(/[^a-z]/g, "");
  const y = b.toLowerCase().replace(/[^a-z]/g, "");
  if (!x || !y) return 0;
  const spelled = similarity(x, y);
  const kx = soundKey(x);
  const ky = soundKey(y);
  const sounded = kx.length >= 2 && ky.length >= 2 ? similarity(kx, ky) * 0.95 : 0;
  return Math.max(spelled, sounded);
}

/** The fixes between what was heard and what it was changed to: words swapped for words that sound alike */
export function diffPairs(before: string, after: string): Pair[] {
  const a = tokens(before);
  const b = tokens(after);
  if (!a.length || !b.length) return [];
  // Longest common run of words, then the swapped blocks between
  const n = a.length;
  const m = b.length;
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) lcs[i][j] = a[i].key === b[j].key ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);

  const blocks: { from: Token[]; to: Token[] }[] = [];
  let i = 0;
  let j = 0;
  let from: Token[] = [];
  let to: Token[] = [];
  const close = () => {
    if (from.length || to.length) blocks.push({ from, to });
    from = [];
    to = [];
  };
  while (i < n || j < m) {
    if (i < n && j < m && a[i].key === b[j].key) {
      close();
      i++;
      j++;
    } else if (j < m && (i >= n || lcs[i][j + 1] >= lcs[i + 1][j])) to.push(b[j++]);
    else from.push(a[i++]);
  }
  close();

  const longest = Math.max(n, m);
  const pairs: Pair[] = [];
  for (const blk of blocks) {
    if (!blk.from.length || !blk.to.length) continue; // only added or only removed: nothing was misheard
    if (blk.from.length > MAX_SPAN || blk.to.length > MAX_SPAN) continue;
    if (longest > 3 && Math.max(blk.from.length, blk.to.length) > longest * 0.6) continue; // rewrote it
    if ([...blk.from, ...blk.to].some((t) => /\d/.test(t.key))) continue; // numbers are facts
    const heard = blk.from.map((t) => t.key).join(" ");
    const meant = blk.to.map((t) => t.raw).join(" ");
    if (heard.replace(/\s/g, "").length < 3 || meant.replace(/\s/g, "").length < 3) continue;
    if (heard === meant.toLowerCase()) continue; // only the capitals changed
    if (soundsAlike(heard, meant) < ALIKE) continue; // changed your mind, not misheard
    pairs.push({ heard, meant });
  }
  return pairs;
}

/** Add fixes to what's learned. Undoing a fix (Nirob → Nuro after nuro → Nirob) forgets it. */
export function remember(list: Learned[], pairs: Pair[], now = Date.now()): Learned[] {
  let out = list.slice();
  for (const p of pairs) {
    const heard = p.heard.trim().toLowerCase().replace(/\s+/g, " ");
    const meant = p.meant.trim().replace(/\s+/g, " ");
    if (!heard || !meant || heard === meant.toLowerCase()) continue;
    const undone = out.some((l) => l.heard === meant.toLowerCase() && l.meant.toLowerCase() === heard);
    out = out.filter((l) => !(l.heard === meant.toLowerCase() && l.meant.toLowerCase() === heard));
    if (undone) continue;
    const same = out.find((l) => l.heard === heard);
    if (same && same.meant.toLowerCase() === meant.toLowerCase()) {
      out = out.map((l) => (l === same ? { ...l, meant, count: l.count + 1, at: now } : l));
    } else {
      out = [...out.filter((l) => l.heard !== heard), { heard, meant, count: 1, at: now }];
    }
  }
  return out.sort((x, y) => y.at - x.at).slice(0, MAX_LEARNED);
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Put back what was meant wherever the speech engine wrote a word it's been corrected on before */
export function applyLearned(text: string, list: Learned[]): string {
  const src = String(text ?? "");
  if (!src.trim() || !list.length) return src;
  const byHeard = new Map(list.map((l) => [l.heard, l.meant]));
  const alternatives = [...byHeard.keys()]
    .sort((x, y) => y.split(" ").length - x.split(" ").length || y.length - x.length)
    .map((h) => h.split(" ").map(escape).join("\\s+"));
  const re = new RegExp(`(^|[^\\p{L}\\p{N}'])(${alternatives.join("|")})(?=$|[^\\p{L}\\p{N}'])`, "giu");
  return src.replace(re, (_all, before: string, word: string) => {
    const meant = byHeard.get(word.toLowerCase().replace(/\s+/g, " "));
    return before + (meant ?? word);
  });
}

/** The words to teach the speech engine: what was meant, most used first */
export function learnedWords(list: Learned[]): string[] {
  return [...new Set(list.slice().sort((x, y) => y.count - x.count || y.at - x.at).map((l) => l.meant))];
}

/** Keep a word that was taught on purpose: each wrong version it was heard as, and the word itself, so the mic
 *  listens out for it (and writes it with the right capitals) even when it was heard right every time */
export function keepTaught(list: Learned[], word: string, heard: string[], now = Date.now()): Learned[] {
  const meant = word.trim().replace(/\s+/g, " ");
  if (!meant) return list;
  const all = [...new Set([meant.toLowerCase(), ...heard.map((h) => h.trim().toLowerCase().replace(/\s+/g, " ")).filter(Boolean)])];
  const fresh = all.map((h) => {
    const same = list.find((l) => l.heard === h && l.meant.toLowerCase() === meant.toLowerCase());
    return { heard: h, meant, count: (same?.count ?? 0) + 1, at: now };
  });
  return [...fresh, ...list.filter((l) => !all.includes(l.heard))].sort((x, y) => y.at - x.at).slice(0, MAX_LEARNED);
}

/** Forget one word and everything it was heard as */
export function forgetWord(list: Learned[], meant: string): Learned[] {
  return list.filter((l) => l.meant.toLowerCase() !== meant.toLowerCase());
}

export type KnownWord = { word: string; /** the wrong versions it puts right */ heard: string[] };

/** What's been learned, one entry per word, newest first */
export function knownWords(list: Learned[]): KnownWord[] {
  const out = new Map<string, KnownWord>();
  for (const l of list.slice().sort((x, y) => y.at - x.at)) {
    const key = l.meant.toLowerCase();
    const known = out.get(key) ?? { word: l.meant, heard: [] };
    if (l.heard !== key) known.heard.push(l.heard);
    out.set(key, known);
  }
  return [...out.values()];
}
