// src/modules/receipt/normalize.ts
// Checks and tidies what a reader returned (Apple Intelligence or the app's own parser), so every item
// can be saved through POST /cost/add. Same rules the server used for DeepSeek's answers.
import { COST_CATEGORIES, ParsedReceipt, ParsedReceiptAdjustment, ParsedReceiptItem, RawReceipt, ReceiptEngine } from "./types";

// Same limits as CostItemDto on the server.
export const COST_NAME_MIN = 3;
export const COST_NAME_MAX = 20;
const COST_AMOUNT_MIN = 0.01;
const COST_AMOUNT_MAX = 100000;

export const TOTAL_TOLERANCE = 0.02;

const CATEGORIES: readonly string[] = COST_CATEGORIES;

export const round2 = (value: number) => Math.round(value * 100) / 100;

/** Card numbers, masked or not. Dropped before anything reads the receipt. */
export function stripSensitiveLines(lines: string[]): string[] {
  return lines
    .map((line) => String(line ?? "").trim())
    .filter((line) => line.length > 0)
    .filter(
      (line) =>
        !/[*xX•]{4,}/.test(line) && // masked card numbers, e.g. ************1234
        !/^[*xX•\s]*\*\s*\d{4}$/.test(line) && // split masked tail, e.g. *1234
        !/\b(?:visa|mastercard|amex|card|eftpos|debit|credit)\b.*\.{3,}\s*\d{4}\b/i.test(line) && // VISA ....5678
        !/\b\d{12,19}\b/.test(line) && // full card numbers
        !/\b(?:\d{4}[ -]){3}\d{1,4}\b/.test(line)
    );
}

export function toCostName(value: unknown): string {
  let name = String(value ?? "").replace(/\s+/g, " ").trim();
  if (name.length > COST_NAME_MAX) {
    // Cut at a word if that keeps most of it ("Basmati Rice 5kg Pack" -> "Basmati Rice 5kg")
    const cut = name.slice(0, COST_NAME_MAX + 1);
    const space = cut.lastIndexOf(" ");
    name = (space >= 12 ? cut.slice(0, space) : name.slice(0, COST_NAME_MAX)).trim();
  }
  if (name.length < COST_NAME_MIN) name = (name ? `${name} item` : "Receipt item").slice(0, COST_NAME_MAX);
  return name;
}

export function toMoney(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const num = typeof value === "number" ? value : Number(String(value).replace(/[$,\s]/g, ""));
  return Number.isFinite(num) ? round2(num) : null;
}

export function toIsoDate(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  // Not in the future (a day of slack for time zones), not older than 5 years.
  const now = Date.now();
  if (d.getTime() > now + 36 * 3600 * 1000) return null;
  if (d.getTime() < now - 5 * 366 * 24 * 3600 * 1000) return null;
  return value;
}

export function normalizeReceipt(raw: RawReceipt, engine: ReceiptEngine): ParsedReceipt {
  const warnings: string[] = [];

  const items: ParsedReceiptItem[] = [];
  for (const it of Array.isArray(raw?.items) ? raw.items : []) {
    const amount = toMoney(it?.amount);
    const name = toCostName(it?.name);
    if (amount === null || amount < COST_AMOUNT_MIN || amount > COST_AMOUNT_MAX) {
      warnings.push(`Skipped "${name}": no valid price`);
      continue;
    }
    items.push({
      name,
      amount,
      category: CATEGORIES.includes(String(it?.category)) ? String(it?.category) : "other",
    });
  }

  const adjustments: ParsedReceiptAdjustment[] = [];
  for (const adj of Array.isArray(raw?.adjustments) ? raw.adjustments : []) {
    const amount = toMoney(adj?.amount);
    if (amount === null || amount === 0 || Math.abs(amount) > COST_AMOUNT_MAX) continue;
    adjustments.push({ label: String(adj?.label ?? "Adjustment").trim().slice(0, 40) || "Adjustment", amount });
  }

  const itemsSum = round2(items.reduce((sum, item) => sum + item.amount, 0));
  const adjustmentsSum = round2(adjustments.reduce((sum, adj) => sum + adj.amount, 0));
  const calculatedTotal = round2(itemsSum + adjustmentsSum);
  const rawTotal = toMoney(raw?.total);
  const total = rawTotal !== null && rawTotal > 0 ? rawTotal : null;

  if (items.length === 0) {
    warnings.push("No items found. Try a clearer photo or add the cost manually.");
  }
  if (total === null) {
    warnings.push("Could not find the receipt total. Please check the amounts.");
  } else if (Math.abs(calculatedTotal - total) > TOTAL_TOLERANCE) {
    warnings.push(
      `Items add up to $${calculatedTotal.toFixed(2)} but the receipt total is $${total.toFixed(2)}. Please check the amounts.`
    );
  }

  const store = typeof raw?.store === "string" && raw.store.trim() ? raw.store.trim().slice(0, 40) : null;

  return {
    store,
    date: toIsoDate(raw?.date),
    items,
    adjustments,
    itemsSum,
    adjustmentsSum,
    calculatedTotal,
    total,
    warnings,
    engine,
  };
}

/** True when the items (plus discounts and fees) add up to the printed total. */
export function addsUp(r: ParsedReceipt): boolean {
  return r.total !== null && r.items.length > 0 && Math.abs(r.calculatedTotal - r.total) <= TOTAL_TOLERANCE;
}

/** How often each price appears at the end of a row ("... 11.20"). */
function rowPriceCounts(lines: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const line of lines) {
    const m = line.match(/(\d+[.,]\d{2})\s*[A-Z^#*]{0,3}\s*$/i);
    if (!m) continue;
    const key = Number(m[1].replace(",", ".")).toFixed(2);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/**
 * The on-device model sometimes lists a product twice. Drop a repeat (same price as the item before it)
 * when the receipt doesn't print that price that many times.
 */
export function dropRepeatedItems<T extends { amount?: number }>(items: T[], lines: string[]): T[] {
  const printed = rowPriceCounts(lines);
  const kept: T[] = [];
  const keptCount = new Map<string, number>();
  for (const item of items) {
    const amount = Number(item.amount);
    const key = Number.isFinite(amount) ? amount.toFixed(2) : "";
    const prev = kept[kept.length - 1];
    const repeat = prev !== undefined && key !== "" && Number(prev.amount).toFixed(2) === key;
    if (repeat && (keptCount.get(key) ?? 0) >= (printed.get(key) ?? 0)) continue;
    kept.push(item);
    keptCount.set(key, (keptCount.get(key) ?? 0) + 1);
  }
  return kept;
}

// Words that don't say what was bought: a store name or "each" on a screenshot proves nothing
const NOT_A_PRODUCT_WORD = new Set([
  "THE", "AND", "FOR", "WITH", "EACH", "PACK", "ITEM", "ITEMS",
  "COLES", "WOOLWORTHS", "WOOLIES", "ALDI", "IGA", "KMART", "TARGET", "BIG",
]);

function productWords(name: string): string[] {
  return (name.toUpperCase().match(/[A-Z]{3,}/g) ?? []).filter((w) => !NOT_A_PRODUCT_WORD.has(w));
}

/**
 * The on-device model can make items up, most of all when the photo isn't a receipt (it copies what
 * a receipt "should" look like). Keep an item only when the scanned text backs it up:
 *   - its price is printed, or
 *   - a word of its name is printed AND its price is a few of a printed price ("2 @ 2.75" -> 5.50).
 * A photo with no prices at all (a recipe, a chat) keeps nothing.
 */
export function keepItemsOnReceipt<T extends { name?: string; amount?: number | string }>(items: T[], lines: string[]): T[] {
  const text = ` ${lines.join(" ").toUpperCase().replace(/[^A-Z0-9.,]+/g, " ")} `;
  const prices = new Set<string>();
  for (const m of lines.join(" ").matchAll(/(\d+)[.,](\d{2})(?!\d)/g)) prices.add(Number(`${m[1]}.${m[2]}`).toFixed(2));

  return items.filter((it) => {
    const amount = toMoney(it?.amount);
    if (amount !== null && prices.has(amount.toFixed(2))) return true;
    const named = productWords(String(it?.name ?? "")).some((w) => (w.length >= 4 ? text.includes(w) : text.includes(` ${w} `)));
    if (!named || amount === null) return false;
    // A few of one printed price: quantity × unit price with no line total printed
    return [...prices].some((p) => {
      const n = amount / Number(p);
      return n >= 2 && n <= 50 && Math.abs(n - Math.round(n)) < 0.001;
    });
  });
}
