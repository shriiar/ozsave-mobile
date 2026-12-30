import test from "node:test";
import assert from "node:assert/strict";
import { newBillRow, editedBillRow, billMatches, billCompare, type BillRowLike } from "../../src/modules/billing/optimistic";
import { patchRow, type Infinite } from "../../src/lib/patchInfinite";
import { isTempId } from "../../src/lib/optimisticSave";

const ME = "me";
const NOW = new Date("2026-12-30T05:00:00.000Z");

function bill(id: string, nextRunAt: string, amount = 10, extra: Partial<BillRowLike> = {}): BillRowLike {
  return {
    _id: id, name: id, amount, amountCents: amount * 100, frequency: "monthly",
    startDate: nextRunAt, nextRunAt, lastRunAt: null, endDate: null, isActive: true,
    createdAt: NOW.toISOString(), updatedAt: NOW.toISOString(), paidBy: ME, sharedBy: [ME], ...extra,
  };
}
const list = (...pages: BillRowLike[][]): Infinite<BillRowLike> => ({ pages: pages.map((data) => ({ data, nextCursor: null, hasMore: false })), pageParams: pages.map(() => undefined) });
const ids = (d: Infinite<BillRowLike> | undefined) => d!.pages.map((p) => p.data.map((r) => r._id));

test("a new bill: first charge on its start day (midnight UTC), like the server", () => {
  const r = newBillRow({ name: "Netflix", amount: 22.99, category: "subscriptions", frequency: "monthly", startDate: "2027-01-05T00:00:00.000Z", clientId: "c_a" }, ME, NOW);
  assert.equal(r._id, "temp-c_a");
  assert.equal(isTempId(r._id), true);
  assert.equal(r.clientId, "c_a");
  assert.equal(r.nextRunAt, "2027-01-05T00:00:00.000Z");
  assert.equal(r.startDate, r.nextRunAt);
  assert.equal(r.amountCents, 2299);
  assert.equal(r.paidBy, ME);
  assert.deepEqual(r.sharedBy, [ME]);
  assert.equal(r.endDate, null);
  assert.equal(r.isActive, true);
});

test("a new split bill with an end date (end of that UTC day)", () => {
  const r = newBillRow({ name: "Internet", amount: 90, category: "utilities", frequency: "monthly", startDate: "2027-01-01T00:00:00.000Z", endDate: "2027-12-01T00:00:00.000Z", paidBy: "sam", sharedBy: ["sam", ME, "ava"], clientId: "c_b" }, ME, NOW);
  assert.equal(r.endDate, "2027-12-01T23:59:59.999Z");
  assert.equal(r.paidBy, "sam");
  assert.deepEqual(r.sharedBy, ["sam", ME, "ava"]);
});

test("an edited bill: only what was sent changes; dates go to midnight UTC; end date can be turned off", () => {
  const old = bill("b1", "2027-01-10T00:00:00.000Z", 50, { endDate: "2027-06-10T00:00:00.000Z", name: "Gym" });
  const e = editedBillRow(old, { amount: 55.5, nextRunAt: "2027-01-20T00:00:00.000Z", endDate: null, isActive: false }, NOW);
  assert.equal(e.name, "Gym");
  assert.equal(e.amount, 55.5);
  assert.equal(e.amountCents, 5550);
  assert.equal(e.nextRunAt, "2027-01-20T00:00:00.000Z");
  assert.equal(e.endDate, null);
  assert.equal(e.isActive, false);
  assert.equal(e.updatedAt, NOW.toISOString());
  const e2 = editedBillRow(old, { endDate: "2027-09-01T00:00:00.000Z", sharedBy: [ME, "sam"] }, NOW);
  assert.equal(e2.endDate, "2027-09-01T00:00:00.000Z");
  assert.deepEqual(e2.sharedBy, [ME, "sam"]);
});

test("filters: paid by, how often, start-date range with today filling the open end", () => {
  const r = bill("b", "2026-12-20T00:00:00.000Z", 10, { paidBy: "sam", frequency: "weekly" });
  assert.equal(billMatches(r, {}, "2026-12-30"), true);
  assert.equal(billMatches(r, { paidBy: ME }, "2026-12-30"), false);
  assert.equal(billMatches(r, { frequency: "monthly" }, "2026-12-30"), false);
  assert.equal(billMatches(r, { from: "2026-12-01" }, "2026-12-30"), true);
  assert.equal(billMatches(r, { from: "2026-12-21" }, "2026-12-30"), false);
  assert.equal(billMatches(bill("f", "2027-02-01T00:00:00.000Z"), { from: "2026-12-01" }, "2026-12-30"), false, "after today when only 'from' is set");
});

test("a new bill goes in at its place in the server's order (latest due first), only where it fits", () => {
  const d = list([bill("c", "2027-03-01T00:00:00.000Z"), bill("b", "2027-02-01T00:00:00.000Z")], [bill("a", "2027-01-01T00:00:00.000Z")]);
  const fresh = newBillRow({ name: "New", amount: 5, category: "other", frequency: "monthly", startDate: "2027-01-15T00:00:00.000Z", clientId: "c_n" }, ME, NOW);
  const out = patchRow(d, fresh._id, fresh, { compare: billCompare({}), insertIfMissing: true, matches: (r) => billMatches(r, {}, "2026-12-30") });
  assert.deepEqual(ids(out), [["c", "b"], ["temp-c_n", "a"]]);
  const filtered = patchRow(d, fresh._id, fresh, { compare: billCompare({}), insertIfMissing: true, matches: (r) => billMatches(r, { paidBy: "sam" }, "2026-12-30") });
  assert.equal(filtered, d, "doesn't fit the filter: list unchanged");
  assert.deepEqual(ids(patchRow(out!, fresh._id, null)), [["c", "b"], ["a"]], "a failed add takes it out again");
});

test("an edit that moves the next charge re-places the row; by-name order ignores case", () => {
  const d = list([bill("c", "2027-03-01T00:00:00.000Z"), bill("b", "2027-02-01T00:00:00.000Z"), bill("a", "2027-01-01T00:00:00.000Z")]);
  const moved = editedBillRow(d.pages[0].data[2], { nextRunAt: "2027-04-01T00:00:00.000Z" }, NOW);
  assert.deepEqual(ids(patchRow(d, "a", moved, { compare: billCompare({}) })), [["a", "c", "b"]]);
  const byName = billCompare({ sortBy: "name", sortOrder: 1 });
  assert.ok(byName(bill("x", NOW.toISOString(), 1, { name: "apple" }), bill("y", NOW.toISOString(), 1, { name: "Banana" })) < 0);
});
