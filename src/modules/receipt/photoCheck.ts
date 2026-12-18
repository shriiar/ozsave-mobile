// src/modules/receipt/photoCheck.ts
// Plain-words tips about the photo ("The photo is blurry. Hold the phone steady and take it again."),
// from the iOS reader's measurements (ReceiptOcr.swift) and from what was read. Android sends no
// measurements, so only the text-based checks run there.
//
// The limits were set on test photos (tests/receipt/tools/make_photos.py), e.g. sharpness is about
// 0.5 for a crisp photo, 0.36 a little blurry, 0.18 blurry.
import { PhotoProblem, PhotoQuality, PhotoTip, ReceiptCheck } from "./types";

export const LIMITS = {
  /** Receipt brightness (0-1) below this: too dark */
  dark: 0.3,
  /** Sharpness of the letters' edges below this: blurry */
  blurry: 0.28,
  /** The receipt fills less than this share of the photo: too far away */
  farArea: 0.12,
  /** No receipt outline found and text lines smaller than this share of the photo's height: too far */
  farTextHeight: 0.0085,
  /** Receipt this many times taller than wide, or this many rows with tiny text: very long */
  longAspect: 3.2,
  longRows: 55,
  longTextHeight: 0.0115,
  /** Ink against paper (0-1) below this, in an otherwise fine photo: faded print */
  faded: 0.25,
  /** Share of the receipt blown out to pure white above this: glare */
  glare: 0.03,
  /** Text lines tilted more than this many degrees, or the receipt's outline skewed this much: angled */
  tilt: 12,
  skew: 0.2,
  skewTilt: 6,
  /** Lines going in different directions by this many degrees: creased or crumpled */
  crumpled: 1.6,
  /** ...or this much, with some words read unsure, when the items don't add up */
  bentLines: 0.4,
  unsureWords: 0.015,
};

const MESSAGES: Record<PhotoProblem, string> = {
  noText: "We couldn’t see any writing in the photo. Take it again, closer and in good light.",
  notReceipt: "This doesn’t look like a receipt. Scan a shopping receipt, or add the cost yourself.",
  tooDark: "The photo is too dark. Turn on the flash or find more light, then take it again.",
  blurry: "The photo is blurry. Hold the phone steady and take it again.",
  tooFar: "The receipt is too far away. Take a closer picture of just the items.",
  tooLong: "This receipt is long. Take it in two pictures: the top half, then the bottom half.",
  cutOff: "Part of the receipt is cut off. Fit the whole receipt in the picture, or take it in two pictures.",
  torn: "Part of the receipt looks torn or folded over. Flatten it out, or add the missing items yourself.",
  crumpled: "The receipt is creased. Flatten it out and take the photo again.",
  faded: "The print is faded, so some words may be wrong. Please check the items.",
  glare: "There’s a shiny spot on the receipt. Tilt the phone a little or move away from the light.",
  angled: "The receipt is at an angle. Hold the phone straight above it.",
};

/** Most important first; only the first two are shown, so the user isn't flooded. */
const ORDER: PhotoProblem[] = [
  "noText",
  "notReceipt",
  "tooDark",
  "blurry",
  "tooFar",
  "tooLong",
  "cutOff",
  "torn",
  "glare",
  "crumpled",
  "faded",
  "angled",
];

export const MAX_TIPS = 2;

export type ReadOutcome = {
  lines: string[];
  itemCount: number;
  check: ReceiptCheck;
  /** Other things that make it look like a receipt: a store name, a date */
  store?: string | null;
};

const PRICE = /\d+[.,]\d{2}(?!\d)/;
const RECEIPT_WORDS =
  /\b(TOTAL|SUBTOTAL|GST|TAX\s+INVOICE|RECEIPT|ABN|EFTPOS|VISA|MASTERCARD|CASH|CHANGE|AMOUNT|BALANCE|PAID|QTY|ITEMS?|SURCHARGE|DISCOUNT)\b/i;

/** Does the text look like a receipt at all: prices with receipt words, or several priced items? */
export function looksLikeReceipt(lines: string[], itemCount = 0): boolean {
  const prices = lines.filter((l) => PRICE.test(l)).length;
  const words = lines.filter((l) => RECEIPT_WORDS.test(l)).length;
  if (prices >= 2 && words >= 1) return true;
  return prices >= 2 && itemCount >= 2;
}

export function photoTips(q: PhotoQuality | null | undefined, read: ReadOutcome): PhotoTip[] {
  const found = new Set<PhotoProblem>();
  const ok = read.check.status === "matches" && read.itemCount > 0;
  const has = (v: number | undefined): v is number => typeof v === "number" && Number.isFinite(v);

  // From the text
  if (!read.lines.length) found.add("noText");
  else if (!looksLikeReceipt(read.lines, read.itemCount)) found.add("notReceipt");

  if (q && read.lines.length) {
    const brightness = has(q.regionBrightness) ? q.regionBrightness : q.brightness;
    if (has(brightness) && brightness < LIMITS.dark) found.add("tooDark");
    if (has(q.sharpness) && q.sharpness < LIMITS.blurry) found.add("blurry");

    const long =
      (has(q.documentAspect) && q.documentAspect >= LIMITS.longAspect) ||
      (read.lines.length >= LIMITS.longRows && has(q.textHeight) && q.textHeight < LIMITS.longTextHeight);
    if (long) found.add("tooLong");
    else if (
      (has(q.documentArea) && q.documentArea < LIMITS.farArea) ||
      (!has(q.documentArea) && has(q.textHeight) && q.textHeight < LIMITS.farTextHeight)
    ) {
      found.add("tooFar");
    }

    const t = q.documentTouches ?? {};
    const textAtEdge = (has(q.textBottom) && q.textBottom < 0.02) || (has(q.textTop) && q.textTop > 0.98);
    if (!ok && (t.top || t.bottom || textAtEdge)) found.add("cutOff");

    const tilt = has(q.tiltDegrees) ? Math.abs(q.tiltDegrees) : 0;
    const skew = has(q.documentSkew) ? q.documentSkew : 0;
    if (tilt > LIMITS.tilt || (skew > LIMITS.skew && tilt > LIMITS.skewTilt)) found.add("angled");
    // An outline that isn't a rectangle while the text is straight: a corner torn off or folded over
    else if (skew > LIMITS.skew && !ok) found.add("torn");

    if (has(q.clippedShare) && q.clippedShare > LIMITS.glare) found.add("glare");
    const fine = !found.has("tooDark") && !found.has("blurry");
    if (fine && has(q.inkContrast) && q.inkContrast < LIMITS.faded) found.add("faded");

    // Creases: lines bending, or a few words read with low confidence, on a photo that's otherwise fine
    // but didn't add up. (A crumpled receipt that still reads correctly needs no tip.)
    const otherwiseFine = found.size === 0;
    const bent = (has(q.angleSpread) && q.angleSpread > LIMITS.crumpled) ||
      (!ok && ((has(q.angleSpread) && q.angleSpread > LIMITS.bentLines) || (has(q.lowConfidenceShare) && q.lowConfidenceShare > LIMITS.unsureWords)));
    if (bent && otherwiseFine) found.add("crumpled");

    // Too far, blurry or dark: so little was read that we can't tell it isn't a receipt
    if (found.has("tooFar") || found.has("blurry") || found.has("tooDark")) found.delete("notReceipt");
  }

  // Not a photo problem we can see, but the bottom is missing: no total, items found, nothing after them
  if (read.check.status === "noTotal" && read.itemCount > 0 && !found.has("cutOff") && !found.has("torn")) {
    const tail = read.lines.slice(-3).join(" ");
    if (!/\b(TOTAL|EFTPOS|VISA|MASTERCARD|CASH|CARD|PAID|THANK)/i.test(tail)) found.add("cutOff");
  }
  // ...or the top is missing: it starts straight into items, with no shop name, and doesn't add up
  if (read.check.status === "short" && !read.store && read.itemCount >= 3 && PRICE.test(read.lines[0] ?? "")) found.add("cutOff");

  // A receipt's outline but no words: it's there, just unreadable
  const message = (problem: PhotoProblem) =>
    problem === "noText" && q && typeof q.documentArea === "number"
      ? "We can see the receipt but can’t read it. Flatten it out, use good light, and take it again."
      : MESSAGES[problem];

  const tips = ORDER.filter((p) => found.has(p)).map<PhotoTip>((problem) => ({
    problem,
    message: message(problem),
    severity: problem === "noText" || problem === "notReceipt" || !ok ? "retake" : "note",
    ...(problem === "tooLong" || problem === "cutOff" ? { secondPhoto: true } : {}),
  }));
  return tips.slice(0, MAX_TIPS);
}
