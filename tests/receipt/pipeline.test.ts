// Apple Intelligence and the parser together: who decides what.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { borrowNames, buildReading, itemRows } from "../../src/modules/receipt/pipeline";

const LINES = [
  "WOOLWORTHS", "ABN 88 000 014 675",
  "HLGS WMEAL BRD 700G   5.50", "WW FC MILK 2L   3.10", "TIMTAM ORIG 200G   5.00", "PRICE REDUCED   -1.50",
  "TOTAL   12.10", "EFTPOS   12.10", "Everyday Rewards 9343",
];
const ai = (items: { name: string; amount: number; category?: string }[], extra: object = {}) => ({
  ok: true as const,
  seconds: 2.4,
  raw: { store: "Woolworths", date: "", items: items.map((i) => ({ category: "groceries", ...i })), adjustments: [{ label: "Price reduced", amount: -1.5 }], total: 12.1, ...extra },
});

describe("buildReading with Apple Intelligence", () => {
  test("parser matches the total: amounts stay the parser's, names come from Apple Intelligence", () => {
    const r = buildReading(LINES, null, ai([
      { name: "Helga's Wholemeal Bread", amount: 5.5 }, { name: "Full Cream Milk 2L", amount: 3.1 }, { name: "Tim Tam Original", amount: 5.0, category: "groceries" },
    ]));
    assert.equal(r.engine, "apple-intelligence");
    assert.deepEqual(r.items.map((i) => i.amount), [5.5, 3.1, 3.5]); // the discount stays on the Tim Tams
    assert.deepEqual(r.items.map((i) => i.name), ["Helga's Wholemeal", "Full Cream Milk 2L", "Tim Tam Original"]);
    assert.equal(r.check.status, "matches");
    assert.match(r.log, /Apple Intelligence named 3\/3/);
  });
  test("Apple Intelligence makes an item up: it's not used (its price isn't on the receipt)", () => {
    const r = buildReading(LINES, null, ai([{ name: "Helga's Wholemeal Bread", amount: 5.5 }, { name: "Avocado", amount: 2.9 }]));
    assert.ok(!r.items.some((i) => /avocado/i.test(i.name)));
    assert.ok(!r.suggestions.some((i) => /avocado/i.test(i.name)));
  });
  test("Apple Intelligence failed: the parser's result, and the reason is logged", () => {
    const r = buildReading(LINES, null, { ok: false, reason: "assetsMissing" });
    assert.equal(r.engine, "on-device");
    assert.equal(r.check.status, "matches");
    assert.match(r.log, /Apple Intelligence failed: assetsMissing/);
  });
  test("not tried (no Apple Intelligence on this phone)", () => {
    assert.match(buildReading(LINES, null, null).log, /not tried/);
  });
  test("only Apple Intelligence matches the total: its items are used", () => {
    // Two-column receipt the parser can't pair: 3 names, 2 prices in the column, one on its row
    const lines = ["CAFE", "Flat White", "Banana Bread", "5.00", "6.50", "Smashed Avo   19.00", "TOTAL   30.50"];
    const r = buildReading(lines, null, {
      ok: true, seconds: 1,
      raw: { items: [{ name: "Flat White", amount: 5, category: "eating_out" }, { name: "Banana Bread", amount: 6.5, category: "eating_out" }, { name: "Smashed Avo", amount: 19, category: "eating_out" }], adjustments: [], total: 30.5 },
    });
    assert.equal(r.check.status, "matches");
    assert.equal(r.items.length, 3);
  });
  test("neither matches: the closer one, and what only the other found is offered", () => {
    const lines = ["IGA", "Milk   3.00", "Bread   4.00", "Lamb Chops ~~~", "TOTAL   15.50"];
    const r = buildReading(lines, null, {
      ok: true, seconds: 1,
      raw: { items: [{ name: "Milk", amount: 3 }, { name: "Bread", amount: 4 }, { name: "Lamb Chops", amount: 8.5 }], adjustments: [], total: 15.5 },
    });
    // 8.50 isn't printed, so keepItemsOnReceipt drops the lamb: the gap is offered for the unreadable row instead
    assert.equal(r.check.status, "short");
    assert.equal(r.suggestions.reduce((s, x) => s + x.amount, 0), 8.5);
  });
  test("Apple Intelligence found no items", () => {
    const lines = ["IGA", "Milk   3.00", "TOTAL   9.00"];
    const r = buildReading(lines, null, { ok: true, seconds: 1, raw: { items: [], adjustments: [] } });
    assert.match(r.log, /found no items/);
  });
});

describe("helpers", () => {
  test("itemRows: up to the total, not the payment details after it", () => {
    assert.deepEqual(itemRows(LINES), LINES.slice(0, 7));
    assert.deepEqual(itemRows(["A   1.00", "SUBTOTAL   1.00", "TOTAL   1.00", "VISA"]), ["A   1.00", "SUBTOTAL   1.00", "TOTAL   1.00"]);
  });
  test("borrowNames matches by price, or the same name when a discount changed the price", () => {
    const local = [{ name: "Timtam Orig", amount: 3.5, category: "groceries" }, { name: "Milk", amount: 3.1, category: "groceries" }];
    const fromAi = [{ name: "Tim Tam Original", amount: 5, category: "groceries" }, { name: "Full Cream Milk", amount: 3.1, category: "groceries" }];
    const { items, borrowed } = borrowNames(local, fromAi);
    assert.equal(borrowed, 2);
    assert.deepEqual(items.map((i) => i.name), ["Tim Tam Original", "Full Cream Milk"]);
    assert.deepEqual(items.map((i) => i.amount), [3.5, 3.1]); // prices always stay the parser's
  });
});
