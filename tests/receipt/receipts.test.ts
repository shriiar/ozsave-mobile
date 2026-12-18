// Every receipt in fixtures/receipts.ts, through the same code the app runs after the photo is read.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { buildReading } from "../../src/modules/receipt/pipeline";
import { ALDI, CAFES, COLES, FUEL, OTHER, ReceiptCase, SHOPS, SIZES, TOTALS, UNSURE, WOOLWORTHS } from "./fixtures/receipts";

function check(c: ReceiptCase) {
  const r = buildReading(c.lines, null, null);
  const e = c.expect;
  const said = `\n  items: ${r.items.map((i) => `${i.name} ${i.amount}`).join("; ")}\n  suggestions: ${r.suggestions
    .map((s) => `${s.name} ${s.amount}`)
    .join("; ")}\n  check: ${JSON.stringify(r.check)} total ${r.total}`;
  assert.equal(r.check.status, e.status, `status${said}`);
  if (e.total !== undefined) assert.equal(r.total, e.total, `total${said}`);
  if (e.amounts) assert.deepEqual(r.items.map((i) => i.amount), e.amounts, `amounts${said}`);
  if (e.count !== undefined) assert.equal(r.items.length, e.count, `count${said}`);
  if (e.names) {
    assert.equal(r.items.length, e.names.length, `names${said}`);
    e.names.forEach((n, i) => assert.ok(r.items[i].name.toLowerCase().includes(n), `item ${i} "${r.items[i].name}" should contain "${n}"${said}`));
  }
  if (e.adjustments) assert.deepEqual(r.adjustments.map((a) => a.amount), e.adjustments, `adjustments${said}`);
  if (e.suggestions) assert.deepEqual(r.suggestions.map((s) => s.amount), e.suggestions, `suggestions${said}`);
  if (e.store !== undefined) assert.equal(r.store, e.store, `store${said}`);
  if (e.date !== undefined) assert.equal(r.date, e.date, `date${said}`);
  if (e.category) r.items.forEach((i) => assert.equal(i.category, e.category, `category of ${i.name}${said}`));
  if (e.refund) assert.ok(r.warnings.some((w) => /refund/i.test(w)), `refund warning${said}`);
  // Never: an item that isn't a valid cost
  for (const i of r.items) {
    assert.ok(i.name.length >= 3 && i.name.length <= 20, `name length "${i.name}"`);
    assert.ok(i.amount >= 0.01, `amount ${i.amount}`);
  }
  // Whenever the result says it matches, it really adds up
  if (r.check.status === "matches") assert.ok(Math.abs(r.calculatedTotal - (r.total ?? NaN)) <= 0.02, `really matches${said}`);
}

const groups: [string, ReceiptCase[]][] = [
  ["Woolworths", WOOLWORTHS],
  ["Coles", COLES],
  ["Aldi", ALDI],
  ["Kmart, Bunnings and other shops", SHOPS],
  ["Cafés and takeaway", CAFES],
  ["Fuel", FUEL],
  ["GST, rounding and totals", TOTALS],
  ["Unsure readings become suggestions", UNSURE],
  ["Not receipts, privacy", OTHER],
  ["Small, big and very long", SIZES],
];

for (const [group, cases] of groups) {
  describe(group, () => {
    for (const c of cases) test(c.name, () => check(c));
  });
}
