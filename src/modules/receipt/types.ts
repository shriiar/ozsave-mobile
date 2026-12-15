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
  /** Which model read it, e.g. "Apple Intelligence" (shown under the receipt header in test builds only). */
  debugNote?: string;
};

/** What a reader returns before it's checked and tidied (normalizeReceipt). */
export type RawReceipt = {
  store?: string | null;
  date?: string | null;
  items?: { name?: string; amount?: number | string; category?: string }[];
  adjustments?: { label?: string; amount?: number | string }[];
  total?: number | string | null;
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
