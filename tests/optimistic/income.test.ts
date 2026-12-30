// Instant income and pay saves: new and edited rows, filters and order, and the top of the Income tab.
// Run: npx tsc -p tests/optimistic --outDir .test-build-income && node --test .test-build-income/tests/optimistic/income.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { patchRow, findRow, type Infinite } from "../../src/lib/patchInfinite";
import { isTempId } from "../../src/lib/optimisticSave";
import {
  changedPay,
  editedIncomeRow,
  incomeCompare,
  incomeMatches,
  newIncomeRow,
  newPay,
  receivedIncomeRow,
  resumedPay,
  stoppedPay,
  tagInOverview,
  withPay,
  withPayBack,
  withUpcoming,
  withWaitingBack,
  withoutPay,
  withoutProjected,
  withoutWaiting,
  type IncomeRowLike,
  type OverviewLike,
  type PayLike,
  type WaitingLike,
} from "../../src/modules/income/optimistic";

const TODAY = "2026-12-30";
function row(id: string, date: string, amount: number, extra: Partial<IncomeRowLike> = {}): IncomeRowLike {
  return { _id: id, name: `Income ${id}`, date: `${date}T00:00:00.000Z`, amount, amountCents: Math.round(amount * 100), status: "confirmed", source: "manual", incomeType: "tfn", tags: [], ...extra };
}
function list(...pages: IncomeRowLike[][]): Infinite<IncomeRowLike> {
  return { pages: pages.map((data, i) => ({ data, nextCursor: `c${i}`, hasMore: i < pages.length - 1 })), pageParams: pages.map((_, i) => (i ? `c${i - 1}` : undefined)) };
}
const ids = (d: Infinite<IncomeRowLike> | undefined) => d!.pages.map((p) => p.data.map((r) => r._id));
const received = { status: "received" };
const newestFirst = incomeCompare({ sortBy: "date", sortOrder: -1 });

test("new one-off money dated today or before is received, with a stand-in id and the phone's tag", () => {
  const r = newIncomeRow({ name: "Tax refund", amount: 612.355, date: "2026-12-29T00:00:00.000Z", clientId: "c_abc" }, TODAY);
  assert.equal(r._id, "temp-c_abc");
  assert.ok(isTempId(r._id));
  assert.equal(r.clientId, "c_abc");
  assert.equal(r.status, "confirmed");
  assert.equal(r.source, "manual");
  assert.equal(r.amountCents, 61236);
  assert.equal(r.notes, null);
  assert.ok(incomeMatches(r, received, TODAY));
});

test("new money dated ahead is still to come: not in the received list", () => {
  const r = newIncomeRow({ name: "Bonus", amount: 100, date: "2027-01-05T00:00:00.000Z" }, TODAY);
  assert.equal(r.status, "pending");
  assert.equal(r.source, "estimate");
  assert.equal(incomeMatches(r, received, TODAY), false);
  assert.ok(incomeMatches(r, { status: "pending" }, TODAY));
  assert.ok(incomeMatches(r, { source: "estimate" }, TODAY));
});

test("a new row goes in its place in the newest-first list", () => {
  const d = list([row("c", "2026-12-28", 10), row("b", "2026-12-20", 20)], [row("a", "2026-12-06", 35)]);
  const r = newIncomeRow({ name: "Gift", amount: 50, date: "2026-12-21T00:00:00.000Z", clientId: "x" }, TODAY);
  const out = patchRow(d, r._id, r, { matches: (x) => incomeMatches(x, received, TODAY), compare: newestFirst, insertIfMissing: true });
  assert.deepEqual(ids(out), [["c", "temp-x"], ["b", "a"]]);
});

test("a new row outside the date filter stays out of that list", () => {
  const d = list([row("b", "2026-12-20", 20)]);
  const r = newIncomeRow({ name: "Gift", amount: 50, date: "2026-11-02T00:00:00.000Z", clientId: "x" }, TODAY);
  const params = { status: "received", from: "2026-12-01", to: "2026-12-31" };
  const out = patchRow(d, r._id, r, { matches: (x) => incomeMatches(x, params, TODAY), compare: incomeCompare(params), insertIfMissing: true });
  assert.equal(out, d, "unchanged");
});

test("an edit changes the row, moves it to its new day, and leaves a list it no longer fits", () => {
  const d = list([row("c", "2026-12-28", 10), row("b", "2026-12-20", 20), row("a", "2026-12-06", 35)]);
  const edited = editedIncomeRow(findRow(d, "a")!.row, { amount: 40, date: "2026-12-29T00:00:00.000Z", notes: "  late  " });
  assert.equal(edited.amountCents, 4000);
  assert.equal(edited.notes, "late");
  const out = patchRow(d, "a", edited, { matches: (x) => incomeMatches(x, received, TODAY), compare: newestFirst });
  assert.deepEqual(ids(out), [["a", "c", "b"]]);
  const filtered = { status: "received", from: "2026-12-01", to: "2026-12-15" };
  const out2 = patchRow(list([row("a", "2026-12-06", 35)]), "a", edited, { matches: (x) => incomeMatches(x, filtered, TODAY), compare: incomeCompare(filtered) });
  assert.deepEqual(ids(out2), [[]]);
});

test("filters follow the server: missed, other sources, income type, a range open at one end", () => {
  assert.equal(incomeMatches(row("a", "2026-12-06", 1, { status: "ignored" }), {}, TODAY), false, "missed hidden by default");
  assert.ok(incomeMatches(row("a", "2026-12-06", 1, { status: "ignored" }), { status: "missed" }, TODAY));
  assert.equal(incomeMatches(row("a", "2026-12-06", 1), { source: "import" }, TODAY), false);
  assert.equal(incomeMatches(row("a", "2026-12-06", 1, { incomeType: "abn" }), { incomeType: "tfn" }, TODAY), false);
  assert.ok(incomeMatches(row("a", "2026-12-06", 1, { incomeType: undefined }), { incomeType: "tfn" }, TODAY), "no type = tfn");
  // only `from`: runs to today
  assert.ok(incomeMatches(row("a", "2026-12-30", 1), { from: "2026-12-01" }, TODAY));
  assert.equal(incomeMatches(row("a", "2026-12-31", 1), { from: "2026-12-01" }, TODAY), false);
});

test("order by amount and by name (case doesn't matter), then by id", () => {
  const byAmount = incomeCompare({ sortBy: "amount", sortOrder: 1 });
  assert.ok(byAmount(row("a", "2026-12-01", 5), row("b", "2026-12-01", 7)) < 0);
  const byName = incomeCompare({ sortBy: "name", sortOrder: 1 });
  assert.ok(byName(row("a", "2026-12-01", 5, { name: "apple" }), row("b", "2026-12-01", 5, { name: "Banana" })) < 0);
  assert.ok(byName(row("a", "2026-12-01", 5, { name: "Same" }), row("b", "2026-12-01", 5, { name: "same" })) < 0, "ties by id");
});

/* ---------------- the top of the tab ---------------- */

function waiting(id: string | null, date: string, amount: number, extra: Partial<WaitingLike> = {}): WaitingLike {
  return { _id: id, name: `Pay ${id}`, amount, date, payday: date, pay: "p1", notes: null, status: "pending", ...extra };
}
function pay(id: string, extra: Partial<PayLike> = {}): PayLike {
  return { _id: id, name: "Woolworths", amount: 1800, frequency: "fortnightly", notes: null, stopped: false, stoppedOn: null, nextPayday: "2027-01-08", ...extra };
}
function overview(extra: Partial<OverviewLike> = {}): OverviewLike {
  return {
    today: TODAY,
    toConfirm: [waiting("w1", "2026-12-25", 1800), waiting("w2", "2026-12-29", 200, { pay: null, name: "Refund" })],
    toConfirmTotal: 2000,
    upcoming: [waiting(null, "2027-01-08", 1800, { projected: true }), waiting("u1", "2027-01-10", 50, { pay: null })],
    pays: [pay("p1")],
    ...extra,
  };
}

test("answering a payday takes it out of 'check your pay'; a failed save puts it back in its place", () => {
  const ov = overview();
  const { next, item, index } = withoutWaiting(ov, "w1");
  assert.deepEqual(next.toConfirm.map((w) => w._id), ["w2"]);
  assert.equal(next.toConfirmTotal, 200);
  assert.equal(index, 0);
  const back = withWaitingBack(next, item!, index);
  assert.deepEqual(back.toConfirm.map((w) => w._id), ["w1", "w2"]);
  assert.equal(back.toConfirmTotal, 2000);
  assert.equal(withWaitingBack(back, item!, index), back, "never twice");
});

test("a received payday becomes a received income row with its real id", () => {
  const r = receivedIncomeRow({ ...waiting("w1", "2026-12-25", 1800), _id: "w1" }, { amount: 1640.5, date: "2026-12-26", notes: " short week " });
  assert.equal(r._id, "w1");
  assert.equal(r.status, "confirmed");
  assert.equal(r.date, "2026-12-26T00:00:00.000Z");
  assert.equal(r.amountCents, 164050);
  assert.equal(r.notes, "short week");
  assert.equal(r.pay, "p1");
  const plain = receivedIncomeRow({ ...waiting("w1", "2026-12-25", 1800), _id: "w1" }, {});
  assert.equal(plain.amount, 1800);
  assert.equal(plain.date, "2026-12-25T00:00:00.000Z");
  assert.ok(incomeMatches(plain, received, TODAY));
});

test("money dated ahead shows under 'coming up' only within the next 45 days", () => {
  const ov = overview();
  const near = withUpcoming(ov, waiting("temp-x", "2027-01-02", 10, { pay: null }));
  assert.deepEqual(near.upcoming.map((u) => u._id), ["temp-x", null, "u1"]);
  assert.equal(withUpcoming(ov, waiting("temp-y", "2027-03-01", 10)), ov);
});

test("a pay's name or amount shows at once, also on paydays worked out ahead; a new schedule shows Updating", () => {
  const ov = overview();
  const { pay: p, reschedule } = changedPay(ov.pays[0], { name: "Woolies", amount: 1900 }, TODAY);
  assert.equal(reschedule, false);
  const out = withPay(ov, p, { reschedule });
  assert.equal(out.pays[0].name, "Woolies");
  assert.equal(out.upcoming[0].amount, 1900, "projected payday follows the pay");
  assert.equal(out.upcoming[1].amount, 50, "other money untouched");
  assert.equal(out.updating, undefined);

  const later = changedPay(ov.pays[0], { frequency: "weekly", nextPayday: "2027-01-04" }, TODAY);
  assert.equal(later.reschedule, true);
  assert.equal(later.pay.nextPayday, "2027-01-04", "a payday after today is known");
  assert.equal(later.pay.updating, false);
  assert.equal(withPay(ov, later.pay, { reschedule: true }).updating, true);

  const today = changedPay(ov.pays[0], { nextPayday: TODAY }, TODAY);
  assert.equal(today.pay.updating, true, "a payday of today: the next one is worked out by the server");
});

test("a new pay shows with a stand-in id; stop and start again", () => {
  const p = newPay({ name: "Uber", amount: 300, frequency: "weekly", nextPayday: "2027-01-02", clientId: "c_p" }, TODAY);
  assert.equal(p._id, "temp-c_p");
  assert.equal(p.nextPayday, "2027-01-02");
  assert.equal(p.updating, false);
  const ov = withPay(overview(), p as PayLike, { reschedule: true });
  assert.deepEqual(ov.pays.map((x) => x._id), ["p1", "temp-c_p"]);
  assert.ok(tagInOverview({ ...ov, pays: [...ov.pays] }, "c_p"));

  const stopped = withoutProjected(withPay(overview(), stoppedPay(pay("p1"), TODAY)), "p1");
  assert.equal(stopped.pays[0].stopped, true);
  assert.equal(stopped.pays[0].stoppedOn, TODAY);
  assert.deepEqual(stopped.upcoming.map((u) => u._id), ["u1"], "its paydays ahead go");

  const resumed = resumedPay(stoppedPay(pay("p1"), TODAY), "2027-01-15", TODAY);
  assert.equal(resumed.stopped, false);
  assert.equal(resumed.nextPayday, "2027-01-15");
});

test("deleting a pay takes its paydays not received with it; a failed delete brings everything back", () => {
  const ov = overview({ pays: [pay("p0", { name: "Old" }), pay("p1")] });
  const { next, removed } = withoutPay(ov, "p1");
  assert.deepEqual(next.pays.map((p) => p._id), ["p0"]);
  assert.deepEqual(next.toConfirm.map((w) => w._id), ["w2"]);
  assert.equal(next.toConfirmTotal, 200);
  assert.deepEqual(next.upcoming.map((u) => u._id), ["u1"]);
  const back = withPayBack(next, removed!);
  assert.deepEqual(back.pays.map((p) => p._id), ["p0", "p1"]);
  assert.deepEqual(back.toConfirm.map((w) => w._id), ["w1", "w2"]);
  assert.equal(back.toConfirmTotal, 2000);
  assert.deepEqual(back.upcoming.map((u) => u._id), [null, "u1"]);
});
