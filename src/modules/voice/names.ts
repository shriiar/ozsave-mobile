// Matching a heard name to a housemate, by spelling and by sound.
//
// Speech-to-text misspells names it doesn't know ("Nirob" comes out "Nuro", "Anfal" as "Andalib"), so a
// name is compared both as written and as a rough sound key (consonants, with sounds that are easily
// confused folded together). Sure -> that housemate; close -> the closest one or two to suggest; nothing
// close -> everyone to choose from.
/** Jaro-Winkler similarity, 0..1: good for short names ("Pria" vs "Priya") */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  if (!a.length || !b.length) return 0;
  const range = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const aHit = new Array(a.length).fill(false);
  const bHit = new Array(b.length).fill(false);
  let matches = 0;
  for (let i = 0; i < a.length; i++) {
    for (let j = Math.max(0, i - range); j < Math.min(b.length, i + range + 1); j++) {
      if (bHit[j] || a[i] !== b[j]) continue;
      aHit[i] = bHit[j] = true;
      matches++;
      break;
    }
  }
  if (!matches) return 0;
  let k = 0;
  let swaps = 0;
  for (let i = 0; i < a.length; i++) {
    if (!aHit[i]) continue;
    while (!bHit[k]) k++;
    if (a[i] !== b[k]) swaps++;
    k++;
  }
  const jaro = (matches / a.length + matches / b.length + (matches - swaps / 2) / matches) / 3;
  let prefix = 0;
  while (prefix < 4 && a[prefix] === b[prefix]) prefix++;
  return jaro + prefix * 0.1 * (1 - jaro);
}


export type Housemate = { id: string; name: string };
export type NameRead = {
  /** The housemate it surely is, or null */
  id: string | null;
  /** When not sure: who to offer, closest first */
  suggestions: string[];
  /** The suggestions really sound like the word (not just everyone, offered because nobody fits) */
  close: boolean;
};

const letters = (s: string) =>
  String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z]/g, "");

/** A rough sound key: "Nirob" -> "nrb", "Nuro" -> "nr", "Priya" -> "pr", "Anfal" -> "anfl" */
export function soundKey(word: string): string {
  let w = letters(word);
  if (!w) return "";
  w = w
    .replace(/ph/g, "f")
    .replace(/(?:bh|v|w)/g, "b")
    .replace(/(?:dh|th)/g, "d")
    .replace(/(?:kh|ck|q|gh|g)/g, "k")
    .replace(/c(?=[eiy])/g, "s")
    .replace(/c/g, "k")
    // "Xawad" and "Xavier" start with a z sound; inside a word it's "ks" ("Alex")
    .replace(/^x/, "z")
    .replace(/x/g, "ks")
    .replace(/(?:sh|z)/g, "s")
    .replace(/j/g, "s")
    .replace(/y/g, "i");
  const first = w[0];
  const rest = w.slice(1).replace(/[aeiouh]/g, "");
  return (first + rest).replace(/(.)\1+/g, "$1");
}

/** It's exactly their first name ("liam", "Liam's"; "xawad" for Xawad13) */
export function isFirstName(heard: string, fullName: string): boolean {
  const h = letters(heard.replace(/['’]s$/, ""));
  return !!h && h === letters(String(fullName ?? "").trim().split(/\s+/)[0]);
}

/** Close enough to be their name with nothing else to go on: nearly the same letters, or the same three or more
 *  sounds. Two sounds aren't enough ("lime" and Liam, "pear" and Priya). */
export function nearlySame(heard: string, fullName: string): boolean {
  const h = letters(heard.replace(/['’]s$/, ""));
  const first = letters(String(fullName ?? "").trim().split(/\s+/)[0]);
  if (h.length < 3 || !first) return false;
  const key = soundKey(h);
  // Not a longer word that only starts the same ("marker" and Mark)
  return (similarity(h, first) >= 0.92 && Math.abs(h.length - first.length) <= 1) || (key.length >= 3 && key === soundKey(first));
}

/** 0..1, how alike a heard word and a housemate's name are */
export function nameScore(heard: string, fullName: string): number {
  const h = letters(heard);
  const full = String(fullName ?? "").trim();
  if (!h || !full) return 0;
  const first = letters(full.split(/\s+/)[0]);
  const whole = letters(full);
  const spelled = Math.max(similarity(h, first), similarity(h, whole));
  const hk = soundKey(h);
  const sounded = hk.length >= 2 ? Math.max(similarity(hk, soundKey(first)), similarity(hk, soundKey(whole))) * 0.95 : 0;
  return Math.max(spelled, sounded);
}

/** Who a heard name is. Sure = clearly closest and close enough; otherwise suggestions to pick from. */
export function readName(heard: string, housemates: Housemate[]): NameRead {
  const ranked = housemates
    .filter((m) => m.name)
    .map((m) => ({ id: m.id, score: nameScore(heard, m.name) }))
    .sort((a, b) => b.score - a.score);
  if (!ranked.length) return { id: null, suggestions: [], close: false };
  const [top, second] = ranked;
  const clear = !second || second.score <= top.score - 0.05;
  // A close mishearing ("Leam" for Liam) counts as sure when it starts with the same letter
  const firstLetter = letters(heard)[0];
  const topName = letters(housemates.find((m) => m.id === top.id)?.name ?? "");
  if (clear && (top.score >= 0.88 || (top.score >= 0.84 && firstLetter === topName[0]))) {
    return { id: top.id, suggestions: [], close: true };
  }
  const close = ranked.filter((r) => r.score >= 0.7).slice(0, 2);
  return { id: null, suggestions: (close.length ? close : ranked.slice(0, 4)).map((r) => r.id), close: close.length > 0 };
}
