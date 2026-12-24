// src/modules/receipt/pipeline.ts
// From the receipt's rows to the checked result, weighing Apple Intelligence against the app's own
// parser. Pure (no native calls), so the tests run it on OCR fixtures without a phone.
//
//   - The parser's arithmetic is exact, so when its items match the receipt total it decides the
//     amounts; Apple Intelligence then only gives the items clearer names and categories.
//   - When only Apple Intelligence's items match the total, its items are used.
//   - When neither matches, the closer one is used and whatever only the other found becomes a
//     suggestion. Nothing unsure is ever added by itself (see reconcile.ts).
import { groupReceiptLines, parseReceiptLocally } from "./localParser";
import { CheckedItem, dropRepeatedItems, keepItemsOnReceipt, normalizeReceipt, round2, stripSensitiveLines, TOTAL_TOLERANCE } from "./normalize";
import { photoTips } from "./photoCheck";
import { checkReceipt } from "./reconcile";
import { ParsedReceipt, PhotoQuality, RawReceipt } from "./types";

export type AiOutcome =
  | { ok: true; raw: RawReceipt; seconds: number }
  | { ok: false; reason: string };

/** Rows ready for both readers: no card numbers, quantity lines joined to their product */
export function prepareLines(rawLines: string[]): string[] {
  return groupReceiptLines(stripSensitiveLines(rawLines));
}

/** Which rows are worth sending to Apple Intelligence: the items part, not the header or payment details */
export function itemRows(lines: string[]): string[] {
  const end = lines.findIndex((l) => /\b(TOTAL|AMOUNT\s+DUE|BALANCE\s+DUE)\b/i.test(l) && !/\bSUB[\s-]?TOTAL\b|\bTOTAL\s+(SAVINGS?|ITEMS?|QTY|DISCOUNTS?)\b/i.test(l));
  return end > 0 ? lines.slice(0, end + 1) : lines;
}

const near = (a: number, b: number) => Math.abs(a - b) <= TOTAL_TOLERANCE;
/** "TIMTAM ORIG 200G" and "Tim Tam Original": the same first 6 letters once spaces are gone */
const samePrefix = (a: string, b: string) => {
  const x = a.toUpperCase().replace(/[^A-Z]/g, ""), y = b.toUpperCase().replace(/[^A-Z]/g, "");
  return x.length >= 6 && y.length >= 6 && x.slice(0, 6) === y.slice(0, 6);
};
const productWords = (name: string) => (name.toUpperCase().match(/[A-Z]{3,}/g) ?? []).filter((w) => w.length >= 3);

/**
 * Gives the parser's items Apple Intelligence's names and categories, matching them up in receipt order
 * by price (or a shared word, when a discount changed the price). Prices always stay the parser's.
 */
export function borrowNames(local: CheckedItem[], ai: CheckedItem[]): { items: CheckedItem[]; borrowed: number } {
  let from = 0;
  let borrowed = 0;
  const items = local.map((it) => {
    for (let j = from; j < ai.length && j < from + 4; j++) {
      const a = ai[j];
      const sameWord = productWords(a.name).some((w) => productWords(it.name).includes(w)) || samePrefix(a.name, it.name);
      if (near(a.amount, it.amount) || sameWord) {
        from = j + 1;
        borrowed++;
        return { ...it, name: a.name, category: a.category !== "other" ? a.category : it.category };
      }
    }
    return it;
  });
  return { items, borrowed };
}

/** Items in `extra` whose prices `base` doesn't have (each price counted as often as it appears) */
function notIn(base: { amount: number }[], extra: CheckedItem[]): CheckedItem[] {
  const left = base.map((b) => b.amount);
  return extra.filter((e) => {
    const i = left.findIndex((a) => Math.abs(a - e.amount) < 0.005);
    if (i >= 0) {
      left.splice(i, 1);
      return false;
    }
    return true;
  });
}

export type Reading = ParsedReceipt & { log: string };

export function buildReading(rawLines: string[], quality: PhotoQuality | null, ai: AiOutcome | null): Reading {
  const lines = prepareLines(rawLines);
  const localRaw = parseReceiptLocally(lines);
  const local = normalizeReceipt(localRaw, "on-device");
  const extras = {
    loose: localRaw.loose,
    priceless: localRaw.priceless,
    tax: localRaw.tax,
    rounding: localRaw.rounding,
    refund: localRaw.refund,
  };
  const localChecked = checkReceipt({ ...local, ...extras });

  let result: ParsedReceipt = localChecked;
  let log = ai === null ? "on-device parser (Apple Intelligence not tried)" : "";

  if (ai && !ai.ok) log = `on-device parser · Apple Intelligence failed: ${ai.reason}`;
  if (ai && ai.ok) {
    // Apple Intelligence's answer is checked like anything else read from a photo: only real item objects
    const rawItems = (Array.isArray(ai.raw?.items) ? ai.raw.items : []).filter((it) => !!it && typeof it === "object");
    const aiItems = dropRepeatedItems(keepItemsOnReceipt(rawItems, lines), lines);
    const aiNorm = normalizeReceipt(
      {
        ...ai.raw,
        items: aiItems,
        store: ai.raw.store || localRaw.store,
        date: ai.raw.date || localRaw.date,
        // The parser's total wins: it reads the TOTAL row itself instead of a model's retelling
        total: localRaw.total ?? ai.raw.total,
      },
      "apple-intelligence"
    );
    const secs = ai.seconds.toFixed(1);

    if (localChecked.check.status === "matches") {
      const { items, borrowed } = borrowNames(local.items, aiNorm.items);
      result = checkReceipt({ ...local, ...extras, items, store: aiNorm.store ?? local.store, engine: borrowed ? "apple-intelligence" : "on-device" });
      log = `parser matched the total; Apple Intelligence named ${borrowed}/${items.length} items (${secs}s)`;
    } else if (!aiNorm.items.length) {
      log = `on-device parser · Apple Intelligence found no items (${secs}s)`;
    } else {
      const aiChecked = checkReceipt({ ...aiNorm, ...extras, adjustments: aiNorm.adjustments });
      if (aiChecked.check.status === "matches") {
        result = aiChecked;
        log = `Apple Intelligence matched the total, the parser didn't (${secs}s)`;
      } else {
        // Neither matches: start from the closer one; what only the other found becomes a suggestion
        const aiCloser =
          aiChecked.check.status !== "noTotal" &&
          (localChecked.check.status === "noTotal" ||
            Math.abs(aiChecked.check.difference) < Math.abs(localChecked.check.difference) - TOTAL_TOLERANCE);
        const [base, other] = aiCloser ? [aiNorm, local] : [local, aiNorm];
        result = checkReceipt({ ...base, ...extras, others: notIn(base.items, other.items).map(({ unsure: _u, ...it }) => it) });
        if (!aiCloser && aiNorm.items.length) {
          const { items, borrowed } = borrowNames(result.items, aiNorm.items);
          if (borrowed) result = { ...result, items, engine: "apple-intelligence" };
        }
        log = `neither matched the total; started from ${aiCloser ? "Apple Intelligence" : "the parser"} (${secs}s)`;
      }
    }
  }

  const tips = photoTips(quality, {
    lines,
    itemCount: result.items.length,
    check: result.check,
    store: result.store,
  });
  // A photo we couldn't read properly: don't offer "the difference" as an item, the misread is the problem
  // (far, blurry, dark, faded or creased photos misread prices; glare and tears just hide items)
  // A second picture is the fix for a cut-off or long receipt, not one big "Other items"
  const misread = new Set(["tooFar", "blurry", "tooDark", "faded", "crumpled", "cutOff", "tooLong"]);
  const retake = tips.some((t) => t.severity === "retake" && misread.has(t.problem));
  const suggestions = retake ? result.suggestions.filter((s) => s.name !== "Other items") : result.suggestions;
  return { ...result, suggestions, photoTips: tips, lines: rawLines, log: `${log} · ${result.check.status}${result.check.status === "matches" ? "" : ` (${round2(result.check.difference)})`}` };
}
