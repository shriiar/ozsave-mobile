// src/modules/receipt/api.ts
import { apiRequest } from "../../lib/api";

/** ===== Types (mobile) ===== */

export type ParsedReceiptItem = {
  name: string;
  amount: number; // dollars
  category: string; // CostCategory value
  paidBy: string;
  sharedBy: string[];
};

export type ParsedReceiptAdjustment = {
  label: string;
  amount: number; // negative = discount
};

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
};

type ApiEnvelope<T> = {
  statusCode: number;
  message: string;
  data: T;
};

/** ===== API ===== */

export const ReceiptApi = {
  /**
   * POST /deepseek/receipt/parse
   * Sends the OCR text lines (never the photo) and gets back cost items to review.
   */
  parseReceipt(lines: string[]) {
    return apiRequest<ApiEnvelope<ParsedReceipt>>("POST", "/deepseek/receipt/parse", { lines }).then(
      (r) => r.data
    );
  },
};
