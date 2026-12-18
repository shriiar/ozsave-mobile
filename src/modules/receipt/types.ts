// src/modules/receipt/types.ts
// A scanned receipt, ready to pre-fill the Add Cost form. Read entirely on the phone.

export type ParsedReceiptItem = {
  name: string;
  amount: number; // dollars
  category: string; // CostCategory value
};

export type ParsedReceiptAdjustment = {
  label: string;
  amount: number; // negative = discount
};

/**
 * Something that might be on the receipt but wasn't added, because we aren't sure: the user decides.
 * "This might be on the receipt: Greek Yoghurt $6.50. Add it?"
 */
export type ReceiptSuggestion = ParsedReceiptItem & {
  /** Plain words: why it wasn't added by itself */
  why: string;
};

/** Do the items (plus discounts and fees) come to the printed total? */
export type ReceiptCheck = {
  status: "matches" | "noTotal" | "short" | "over";
  /** Items + discounts + fees */
  counted: number;
  /** total - counted: positive = something is missing, negative = too much was added */
  difference: number;
};

export type PhotoProblem =
  | "noText"
  | "notReceipt"
  | "tooFar"
  | "blurry"
  | "tooDark"
  | "tooLong"
  | "cutOff"
  | "torn"
  | "crumpled"
  | "faded"
  | "glare"
  | "angled";

/** A plain-words tip about the photo: "The photo is blurry. Hold the phone steady and take it again." */
export type PhotoTip = {
  problem: PhotoProblem;
  message: string;
  /** "retake": the photo stopped us reading it properly. "note": read fine, but worth knowing next time. */
  severity: "retake" | "note";
  /** For a long receipt: offer to add a second picture of the rest */
  secondPhoto?: boolean;
};

/** Which reader produced the result: Apple Intelligence, or the app's own parser. */
export type ReceiptEngine = "apple-intelligence" | "on-device";

export type ParsedReceipt = {
  store: string | null;
  date: string | null; // YYYY-MM-DD
  items: ParsedReceiptItem[];
  adjustments: ParsedReceiptAdjustment[];
  itemsSum: number;
  adjustmentsSum: number;
  calculatedTotal: number;
  total: number | null;
  warnings: string[];
  engine: ReceiptEngine;
  /** Things that might be on the receipt, for the user to add or ignore */
  suggestions: ReceiptSuggestion[];
  check: ReceiptCheck;
  photoTips: PhotoTip[];
  /** The receipt's rows as read (kept in memory only), so a second picture can be joined to this one */
  lines?: string[];
  /** Which model read it, e.g. "Apple Intelligence" (shown under the receipt header in test builds only). */
  debugNote?: string;
};

/** What a reader returns before it's checked and tidied (normalizeReceipt). */
export type RawReceipt = {
  store?: string | null;
  date?: string | null;
  items?: { name?: string; amount?: number | string; category?: string; unsure?: string }[];
  adjustments?: { label?: string; amount?: number | string }[];
  total?: number | string | null;
  /** Prices printed on the receipt that no item took, with the words next to them */
  loose?: { text: string; amount: number }[];
  /** A refund or void receipt: money back, not a cost */
  refund?: boolean;
};

/** Measurements of the photo from the iOS reader (ReceiptOcr.swift). All optional: Android sends none. */
export type PhotoQuality = {
  width?: number;
  height?: number;
  textCount?: number;
  /** Median height of a line of text, as a share of the photo's height */
  textHeight?: number;
  textHeightPx?: number;
  meanConfidence?: number;
  lowConfidenceShare?: number;
  textTop?: number;
  textBottom?: number;
  textLeft?: number;
  textRight?: number;
  tiltDegrees?: number;
  angleSpread?: number;
  /** Share of the photo the receipt fills */
  documentArea?: number;
  /** Receipt height / width */
  documentAspect?: number;
  /** 0 = a neat rectangle; bigger = angled, folded or torn */
  documentSkew?: number;
  documentTouches?: { top?: boolean; bottom?: boolean; left?: boolean; right?: boolean };
  brightness?: number;
  regionBrightness?: number;
  clippedShare?: number;
  regionDarkShare?: number;
  inkContrast?: number;
  sharpness?: number;
};

/** Must match CostCategory on the server. */
export const COST_CATEGORIES = [
  "groceries",
  "rent",
  "utilities",
  "transport",
  "private_transport",
  "eating_out",
  "shopping",
  "health",
  "entertainment",
  "education",
  "subscriptions",
  "personal_care",
  "insurance",
  "travel",
  "other",
] as const;
