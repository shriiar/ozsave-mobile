// src/modules/receipt/reconcile.ts
// Checks the items against the receipt total, and never guesses: anything the readers aren't sure of,
// or anything needed to make the items match the total, is offered to the user as a suggestion
// ("This might be on the receipt: add it?") instead of being added by itself.
//
// An item goes straight into the list only when:
//   - the reader read it cleanly, or
//   - the receipt total proves it (with it, the items match the total exactly, and no other choice does).
import { cleanItemName } from "./localParser";
import { CheckedItem, COST_AMOUNT_MAX, NormalizedReceipt, round2, toCostName, TOTAL_TOLERANCE } from "./normalize";
import { ParsedReceipt, ParsedReceiptAdjustment, ParsedReceiptItem, ReceiptCheck, ReceiptSuggestion } from "./types";

export type CheckInput = NormalizedReceipt & {
  /** Prices printed on the receipt that no item took */
  loose?: { text: string; amount: number }[];
  /** Item rows whose price couldn't be read */
  priceless?: string[];
  tax?: { amount: number; included: boolean } | null;
  rounding?: number | null;
  refund?: boolean;
  /** Items only the other reader found (e.g. Apple Intelligence but not the text reader) */
  others?: ParsedReceiptItem[];
};

const money = (n: number) => `$${n.toFixed(2)}`;
const sum = (list: { amount: number }[]) => round2(list.reduce((s, it) => s + it.amount, 0));
const near = (a: number, b: number, tol = TOTAL_TOLERANCE) => Math.abs(a - b) <= tol;

/** The subsets of `pool` whose amounts add up to `target`. Small pools only (2^n). */
function subsetsMatching<T extends { amount: number }>(pool: T[], target: number, limit = 2): T[][] {
  const found: T[][] = [];
  if (pool.length > 14) return found;
  for (let mask = 1; mask < 1 << pool.length && found.length < limit; mask++) {
    const pick = pool.filter((_, i) => mask & (1 << i));
    if (near(sum(pick), target)) found.push(pick);
  }
  return found;
}

function mainCategory(items: ParsedReceiptItem[]): string {
  const counts = new Map<string, number>();
  for (const it of items) counts.set(it.category, (counts.get(it.category) ?? 0) + 1);
  let best = "other";
  let n = 0;
  for (const [category, c] of counts) if (c > n) [best, n] = [category, c];
  return best;
}

const plain = ({ unsure: _unsure, ...item }: CheckedItem): ParsedReceiptItem => item;

export function checkReceipt(input: CheckInput): ParsedReceipt {
  const { total } = input;
  const adjustments: ParsedReceiptAdjustment[] = [...input.adjustments];
  const suggestions: ReceiptSuggestion[] = [];
  const warnings: string[] = [];
  const all = input.items;
  let items: ParsedReceiptItem[] = all.filter((it) => !it.unsure).map(plain);
  let unsure = all.filter((it) => !!it.unsure);
  const category = mainCategory(all.length ? all : input.others ?? []);

  const finish = (status?: ReceiptCheck["status"]): ParsedReceipt => {
    const itemsSum = sum(items);
    const adjustmentsSum = sum(adjustments);
    const counted = round2(itemsSum + adjustmentsSum);
    const difference = total === null ? 0 : round2(total - counted);
    const check: ReceiptCheck = {
      status: status ?? (total === null ? "noTotal" : near(difference, 0) ? "matches" : difference > 0 ? "short" : "over"),
      counted,
      difference,
    };
    if (check.status === "noTotal" && items.length + suggestions.length > 0) {
      warnings.push("We couldn’t find the receipt total, so please check the items.");
    } else if (check.status === "short") {
      warnings.push(`The items come to ${money(counted)}, but the receipt total is ${money(total!)}.`);
    } else if (check.status === "over") {
      warnings.push(`The items come to ${money(counted)}, more than the receipt total of ${money(total!)}. Please check the amounts.`);
    }
    return {
      store: input.store,
      date: input.date,
      items,
      adjustments,
      itemsSum,
      adjustmentsSum,
      calculatedTotal: counted,
      total,
      warnings,
      engine: input.engine,
      suggestions,
      check,
      photoTips: [],
    };
  };

  // A refund: money back, nothing to add as a cost
  if (input.refund) {
    items = [];
    warnings.push("This is a refund receipt, so there’s no cost to add.");
    return finish("noTotal");
  }

  const everything = round2(sum(all) + sum(adjustments));

  // GST added on top (subtotal + GST = total) or cash rounding: only when the numbers prove it
  if (total !== null && !near(everything, total, 0.005)) {
    const gap = round2(total - everything);
    if (input.tax && !input.tax.included && near(gap, input.tax.amount)) {
      adjustments.push({ label: "GST", amount: input.tax.amount });
    } else if (input.rounding && near(gap, input.rounding, 0.005)) {
      adjustments.push({ label: "Rounding", amount: input.rounding });
    }
  }

  // No total: nothing proves the unsure items
  if (total === null) {
    unsure.forEach((it) => suggestions.push({ ...plain(it), why: it.unsure! }));
    return finish();
  }

  // Everything together matches the total: the total proves even the unsure ones
  if (near(round2(sum(all) + sum(adjustments)), total)) {
    items = all.map(plain);
    return finish();
  }

  let gap = round2(total - sum(items) - sum(adjustments));

  // Exactly one choice of unsure items makes it match: the total proves those
  if (unsure.length) {
    const matches = subsetsMatching(unsure, gap);
    if (matches.length === 1) {
      const proven = new Set(matches[0]);
      items = all.filter((it) => !it.unsure || proven.has(it)).map(plain);
      unsure = unsure.filter((it) => !proven.has(it));
      gap = round2(gap - sum(matches[0]));
    }
    unsure.forEach((it) => suggestions.push({ ...plain(it), why: it.unsure! }));
  }
  // What's left if the user adds every suggestion so far
  let left = round2(gap - sum(suggestions));

  // Too much: one item that, taken out, makes it match (read twice, or not an item at all)
  if (left < -TOTAL_TOLERANCE) {
    const culprits = items.filter((it) => near(it.amount, -left, 0.005));
    if (culprits.length === 1 || (culprits.length > 1 && culprits.every((c) => c.name === culprits[0].name))) {
      const out = culprits[culprits.length - 1];
      items = items.filter((it) => it !== out);
      suggestions.push({ ...out, why: "Without it, the items match the receipt total. It might have been read twice." });
      left = round2(left + out.amount);
    }
  }

  // Too little: a price printed on the receipt that equals the gap, or what the other reader found
  if (left > TOTAL_TOLERANCE) {
    const stray = (input.loose ?? []).filter((l) => near(l.amount, left, 0.005));
    if (stray.length === 1) {
      const name = stray[0].text ? toCostName(cleanItemName(stray[0].text)) : "Receipt item";
      suggestions.push({ name, amount: stray[0].amount, category, why: "This price is on the receipt but wasn’t matched to an item." });
      left = round2(left - stray[0].amount);
    }
  }
  if (left > TOTAL_TOLERANCE && input.others?.length) {
    const fits = subsetsMatching(input.others, left, 1)[0] ?? input.others.filter((o) => o.amount <= left + TOTAL_TOLERANCE);
    for (const o of fits) {
      if (o.amount > left + TOTAL_TOLERANCE) continue;
      suggestions.push({ ...o, why: "One reader found this and the other didn’t." });
      left = round2(left - o.amount);
    }
  }

  // Still short: offer the difference itself, named after the one unreadable row if there is one
  // (never more than one cost can be: a misread total isn't offered as an item)
  if (left > TOTAL_TOLERANCE && left <= COST_AMOUNT_MAX) {
    const one = input.priceless?.length === 1 ? input.priceless[0] : null;
    suggestions.push({
      name: one ? toCostName(one) : "Other items",
      amount: left,
      category,
      why: one
        ? "Its price couldn’t be read. This is what’s left of the receipt total."
        : "The receipt total is this much more than the items we could read.",
    });
  }

  return finish();
}
