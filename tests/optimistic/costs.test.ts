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

test("a new cost's row: just yours, or split, before the server has it", async () => {
  const { newCostRow, isTempCostId } = await import("../../src/modules/cost/optimistic");
  const mine = newCostRow({ name: "Coles", amount: 12.5, category: "groceries", date: "2026-12-30T00:00:00.000Z", clientId: "c_x" }, ME);
  assert.equal(mine._id, "temp-c_x");
  assert.equal(isTempCostId(mine._id), true);
  assert.equal(mine.clientId, "c_x");
  assert.equal(mine.paidBy, ME);
  assert.equal(mine.sharedCount, 1);
  assert.equal(mine.userShare, 12.5);
  const split = newCostRow({ name: "Rent", amount: 100, category: "rent", paidBy: "sam", sharedBy: ["sam", ME, "ava"], clientId: "c_y" }, ME);
  assert.equal(split.userShare, 33.33);
  assert.equal(split.includesMe, true);
  const notMine = newCostRow({ name: "Gift", amount: 30, category: "other", paidBy: ME, sharedBy: ["sam", "ava"], clientId: "c_z" }, ME);
  assert.equal(notMine.userShare, 0);
  assert.equal(costMatches(notMine, {}, ME, "2026-12-30"), true, "you paid, so it's in your list");
});

test("a new cost goes in at its place, and only in lists it fits", () => {
  const d = list([row("c", "2026-12-21", 10), row("b", "2026-12-18", 20)], [row("a", "2026-12-06", 35)]);
  const fresh = row("temp-c_new", "2026-12-19", 5);
  const out = patchRow(d, fresh._id, fresh, { compare: newestFirst, insertIfMissing: true, matches: (r) => costMatches(r, {}, ME, "2026-12-30") });
  assert.deepEqual(ids(out), [["c", "temp-c_new"], ["b", "a"]]);
  const filtered = patchRow(d, fresh._id, fresh, { compare: newestFirst, insertIfMissing: true, matches: (r) => costMatches(r, { category: "rent" }, ME, "2026-12-30") });
  assert.equal(filtered, d, "doesn't fit the filter: list unchanged");
  const gone = patchRow(out, fresh._id, null);
  assert.deepEqual(ids(gone), [["c", "b"], ["a"]], "a failed add takes it out again");
});

test("the edit sheet's copy from a list row: only when the phone knows everyone on it", async () => {
  const { fullCostFromRow } = await import("../../src/modules/cost/optimistic");
  const people = [{ _id: ME, name: "Ava Tester" }, { _id: "ben", name: "Ben Tester" }];
  const row = { _id: "x", name: "Rent", category: "rent", date: "2026-12-01T00:00:00.000Z", amount: 90, amountCents: 9000, userShare: 45, paidBy: ME, sharedBy: [ME, "ben"], notes: "Dec", addedBy: ME, updatedBy: "ben" };
  const full = fullCostFromRow(row, people)!;
  assert.equal(full.paidBy.name, "Ava Tester");
  assert.deepEqual(full.sharedBy.map((p) => p.name), ["Ava Tester", "Ben Tester"]);
  assert.equal(full.notes, "Dec");
  assert.equal(full.updatedBy.name, "Ben Tester");
  assert.equal(fullCostFromRow({ ...row, sharedBy: undefined }, people), null, "older server: wait for the full cost");
  assert.equal(fullCostFromRow({ ...row, sharedBy: [ME, "gone"] }, people), null, "someone who left: wait");
  assert.equal(fullCostFromRow({ ...row, locked: true }, people), null, "locked: wait");
  assert.equal(fullCostFromRow({ ...row, addedBy: "stranger" }, people)!.addedBy.name, "", "unknown adder only blanks the line");
});

test("an edit keeps the row's split and notes true, for reopening before the list reloads", () => {
  const old = { ...row("x", "2026-12-01", 90), sharedBy: [ME, "ben"], notes: "old" } as any;
  const out = editedCostRow(old, { sharedBy: [ME], notes: "new" }, ME) as any;
  assert.deepEqual(out.sharedBy, [ME]);
  assert.equal(out.notes, "new");
  const plain = editedCostRow(row("y", "2026-12-01", 10), { sharedBy: [ME] }, ME) as any;
  assert.equal(plain.sharedBy, undefined, "older server rows don't get fields they never had");
});
