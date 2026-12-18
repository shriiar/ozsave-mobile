// The "never guess" rules, one at a time.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { checkReceipt, CheckInput } from "../../src/modules/receipt/reconcile";

const item = (name: string, amount: number, unsure?: string) => ({ name, amount, category: "groceries", ...(unsure ? { unsure } : {}) });
const input = (over: Partial<CheckInput>): CheckInput => ({
  store: "Coles", date: null, items: [], adjustments: [], total: null, engine: "on-device", ...over,
});

describe("checkReceipt", () => {
  test("matches: all items in, no suggestions, no warnings", () => {
    const r = checkReceipt(input({ items: [item("Milk", 3.1), item("Bread", 4.5)], total: 7.6 }));
    assert.equal(r.check.status, "matches");
    assert.equal(r.items.length, 2);
    assert.deepEqual(r.suggestions, []);
    assert.deepEqual(r.warnings, []);
  });
  test("two cents out is still a match (cash rounding)", () => {
    assert.equal(checkReceipt(input({ items: [item("Milk", 3.12)], total: 3.1 })).check.status, "matches");
  });
  test("three cents out is not", () => {
    assert.equal(checkReceipt(input({ items: [item("Milk", 3.13)], total: 3.1 })).check.status, "over");
  });
  test("discounts and fees count towards the total", () => {
    const r = checkReceipt(input({ items: [item("Milk", 10)], adjustments: [{ label: "Discount", amount: -2 }, { label: "Tip", amount: 1 }], total: 9 }));
    assert.equal(r.check.status, "matches");
    assert.equal(r.calculatedTotal, 9);
  });
  test("an unsure item the total proves goes in", () => {
    const r = checkReceipt(input({ items: [item("Milk", 3), item("Bread", 4, "The price was hard to read")], total: 7 }));
    assert.equal(r.items.length, 2);
    assert.deepEqual(r.suggestions, []);
  });
  test("an unsure item the total doesn't prove is a suggestion, with the reason", () => {
    const r = checkReceipt(input({ items: [item("Milk", 3), item("Bread", 4, "The price was hard to read")], total: 9 }));
    assert.deepEqual(r.items.map((i) => i.name), ["Milk"]);
    assert.equal(r.suggestions[0].name, "Bread");
    assert.equal(r.suggestions[0].why, "The price was hard to read");
    assert.equal(r.check.status, "short");
  });
  test("of several unsure items, only the one choice that matches goes in", () => {
    const r = checkReceipt(input({ items: [item("A", 1), item("B", 2, "?"), item("C", 5, "?"), item("D", 7.5, "?")], total: 8.5 }));
    assert.deepEqual(r.items.map((i) => i.name), ["A", "D"]);
    assert.deepEqual(r.suggestions.map((s) => s.name), ["B", "C"]);
    assert.equal(r.check.status, "matches");
  });
  test("two different choices match: neither is picked, both offered", () => {
    const r = checkReceipt(input({ items: [item("A", 1), item("B", 2, "?"), item("C", 2, "?")], total: 3 }));
    assert.deepEqual(r.items.map((i) => i.name), ["A"]);
    assert.equal(r.suggestions.length, 2);
  });
  test("no total: unsure items are suggestions, sure ones go in, a warning asks to check", () => {
    const r = checkReceipt(input({ items: [item("Milk", 3), item("Bread", 4, "?")] }));
    assert.equal(r.check.status, "noTotal");
    assert.deepEqual(r.items.map((i) => i.name), ["Milk"]);
    assert.equal(r.suggestions.length, 1);
    assert.match(r.warnings[0], /couldn’t find the receipt total/);
  });
  test("short: a loose price equal to the gap is offered", () => {
    const r = checkReceipt(input({ items: [item("Milk", 3)], total: 8.5, loose: [{ text: "LAMB CHOPS", amount: 5.5 }, { text: "", amount: 2 }] }));
    assert.deepEqual(r.suggestions.map((s) => [s.name, s.amount]), [["Lamb Chops", 5.5]]);
  });
  test("short: one row with an unreadable price is offered for what's left", () => {
    const r = checkReceipt(input({ items: [item("Milk", 3)], total: 8.5, priceless: ["Sourdough Loaf"] }));
    assert.deepEqual(r.suggestions.map((s) => [s.name, s.amount]), [["Sourdough Loaf", 5.5]]);
  });
  test("short with nothing to go on: the difference itself, named 'Other items', in the receipt's main category", () => {
    const r = checkReceipt(input({ items: [item("Milk", 3)], total: 8.5 }));
    assert.deepEqual(r.suggestions.map((s) => [s.name, s.amount, s.category]), [["Other items", 5.5, "groceries"]]);
  });
  test("short: items only the other reader found are offered", () => {
    const r = checkReceipt(input({ items: [item("Milk", 3)], total: 8.5, others: [item("Lamb", 5.5)] }));
    assert.deepEqual(r.suggestions.map((s) => s.name), ["Lamb"]);
  });
  test("over: an item read twice is taken out and offered back", () => {
    const r = checkReceipt(input({ items: [item("Milk", 3), item("Bread", 4), item("Bread", 4)], total: 7 }));
    assert.deepEqual(r.items.map((i) => i.name), ["Milk", "Bread"]);
    assert.equal(r.suggestions[0].name, "Bread");
    assert.equal(r.check.status, "matches");
  });
  test("over with two different culprits: nothing taken out", () => {
    const r = checkReceipt(input({ items: [item("Milk", 4), item("Bread", 4), item("Eggs", 3)], total: 7 }));
    assert.equal(r.items.length, 3);
    assert.equal(r.check.status, "over");
  });
  test("GST added on top is added only when the numbers prove it", () => {
    const proven = checkReceipt(input({ items: [item("Labour", 100)], total: 110, tax: { amount: 10, included: false } }));
    assert.deepEqual(proven.adjustments, [{ label: "GST", amount: 10 }]);
    const included = checkReceipt(input({ items: [item("Labour", 100)], total: 110, tax: { amount: 10, included: true } }));
    assert.deepEqual(included.adjustments, []);
  });
  test("a refund receipt gives no items", () => {
    const r = checkReceipt(input({ items: [item("Towel", 8)], total: 8, refund: true }));
    assert.equal(r.items.length, 0);
    assert.match(r.warnings[0], /refund/);
  });
  test("the check says how far out it is", () => {
    const r = checkReceipt(input({ items: [item("Milk", 3)], total: 10 }));
    assert.equal(r.check.counted, 3);
    assert.equal(r.check.difference, 7);
    assert.match(r.warnings[0], /\$3\.00.*\$10\.00/);
  });
});
