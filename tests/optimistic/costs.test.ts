// Instant cost edits: changing a row in the cached list, filters and order. `npm run test:optimistic`
import { test } from "node:test";
import assert from "node:assert/strict";
import { patchRow, findRow, type Infinite } from "../../src/lib/patchInfinite";
import { editedCostRow, costMatches, costCompare, type CostRowLike } from "../../src/modules/cost/optimistic";

const ME = "me";
function row(id: string, date: string, amount: number, extra: Partial<CostRowLike> = {}): CostRowLike {
  return { _id: id, name: `Cost ${id}`, category: "groceries", date: `${date}T00:00:00.000Z`, amount, amountCents: Math.round(amount * 100), userShare: amount, paidBy: ME, sharedCount: 1, includesMe: true, ...extra };
}
function list(...pages: CostRowLike[][]): Infinite<CostRowLike> {
  return { pages: pages.map((data, i) => ({ data, nextCursor: `c${i}`, hasMore: i < pages.length - 1 })), pageParams: pages.map((_, i) => (i ? `c${i - 1}` : undefined)) };
}
const ids = (d: Infinite<CostRowLike> | undefined) => d!.pages.map((p) => p.data.map((r) => r._id));
const newestFirst = costCompare({ sortBy: "date", sortOrder: -1 });

test("an edited row changes in place and keeps its page", () => {
  const d = list([row("c", "2026-12-21", 10), row("b", "2026-12-18", 20)], [row("a", "2026-12-06", 35)]);
  const out = patchRow(d, "a", { ...row("a", "2026-12-06", 36) }, { compare: newestFirst });
  assert.deepEqual(ids(out), [["c", "b"], ["a"]]);
  assert.equal(findRow(out, "a")!.row.amount, 36);
  assert.equal(out!.pages[1].nextCursor, "c1", "page cursors are kept");
});

test("a new date moves the row to its day, across pages", () => {
  const d = list([row("c", "2026-12-21", 10), row("b", "2026-12-18", 20)], [row("a", "2026-12-06", 35)]);
  const out = patchRow(d, "a", row("a", "2026-12-20", 35), { compare: newestFirst });
  assert.deepEqual(ids(out), [["c", "a"], ["b"]]);
});

test("a row that no longer fits the filter leaves, and the last page shrinks", () => {
  const d = list([row("c", "2026-12-21", 10), row("b", "2026-12-18", 20)], [row("a", "2026-12-06", 35)]);
  const out = patchRow(d, "c", row("c", "2026-12-21", 10, { category: "rent" }), {
    matches: (r) => costMatches(r, { category: "groceries" }, ME, "2026-12-30"),
    compare: newestFirst,
  });
  assert.deepEqual(ids(out), [["b", "a"], []]);
});

test("putting a row back (undo) adds it again where it belongs", () => {
  const d = list([row("b", "2026-12-18", 20)], [row("a", "2026-12-06", 35)]);
  const out = patchRow(d, "c", row("c", "2026-12-21", 10), { compare: newestFirst, insertIfMissing: true });
  assert.deepEqual(ids(out), [["c"], ["b", "a"]]);
  const noOrder = patchRow(d, "c", row("c", "2026-12-21", 10), { insertIfMissing: true, at: 1 });
  assert.deepEqual(ids(noOrder), [["b"], ["c", "a"]]);
});

test("a row that isn't in the list is left alone unless asked to add it", () => {
  const d = list([row("b", "2026-12-18", 20)]);
  assert.equal(patchRow(d, "zzz", row("zzz", "2026-12-18", 1), { compare: newestFirst }), d);
  assert.equal(patchRow(undefined, "a", null), undefined);
});

test("equal dates keep the server's order (by id, same way round)", () => {
  const d = list([row("b2", "2026-12-18", 20), row("b1", "2026-12-18", 5)]);
  const out = patchRow(d, "b1", row("b1", "2026-12-18", 6), { compare: newestFirst });
  assert.deepEqual(ids(out), [["b2", "b1"]]);
  const byAmount = patchRow(d, "b1", row("b1", "2026-12-18", 60), { compare: costCompare({ sortBy: "amount", sortOrder: -1 }) });
  assert.deepEqual(ids(byAmount), [["b1", "b2"]]);
});

test("the edited row works out amount, split and your share like the server", () => {
  const old = row("a", "2026-12-06", 90, { sharedCount: 3, includesMe: true, userShare: 30 });
  const r = editedCostRow(old, { amount: 100, paidBy: "sam", sharedBy: ["sam", ME, "ava"] }, ME);
  assert.equal(r.amountCents, 10000);
  assert.equal(r.userShare, 33.33);
  assert.equal(r.paidBy, "sam");
  const notMine = editedCostRow(old, { sharedBy: ["sam", "ava"] }, ME);
  assert.equal(notMine.includesMe, false);
  assert.equal(notMine.userShare, 0);
  const sameSplit = editedCostRow(old, { amount: 12.345 }, ME); // just yours or split unchanged: no split sent
  assert.equal(sameSplit.amount, 12.35);
  assert.equal(sameSplit.amountCents, 1235);
  assert.equal(sameSplit.userShare, 4.12);
  assert.equal(sameSplit.sharedCount, 3);
});

test("filters: yours, paid by, only mine, category and dates", () => {
  const r = row("a", "2026-12-06", 10, { paidBy: "sam", includesMe: true });
  assert.equal(costMatches(r, {}, ME, "2026-12-30"), true);
  assert.equal(costMatches({ ...r, includesMe: false }, {}, ME, "2026-12-30"), false, "not yours any more");
  assert.equal(costMatches(r, { paidBy: "sam" }, ME, "2026-12-30"), true);
  assert.equal(costMatches(r, { isOnlyUserCost: true }, ME, "2026-12-30"), false);
  assert.equal(costMatches(r, { category: "all" }, ME, "2026-12-30"), true);
  assert.equal(costMatches(r, { from: "2026-12-01", to: "2026-12-06" }, ME, "2026-12-30"), true);
  assert.equal(costMatches(r, { from: "2026-12-07" }, ME, "2026-12-30"), false);
  assert.equal(costMatches(r, { to: "2026-12-31" }, ME, "2026-12-30"), false, "only 'to': runs from today");
});
