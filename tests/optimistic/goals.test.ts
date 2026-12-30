// Instant goal saves: what the phone shows at once, and putting it back when a save fails. `npm run test:optimistic`
import { test } from "node:test";
import assert from "node:assert/strict";
import {
    daysUntil,
    editedGoal,
    finishedFrom,
    hasTag,
    isUpdating,
    moreTimeGoal,
    newGoalStandIn,
    patchFinished,
    patchGoal,
    restore,
    savedGoal,
    type FinishedLike,
    type GoalLike,
    type GoalsDataLike,
} from "../../src/modules/goals/optimistic";

const TODAY = "2026-12-30";

function goal(id: string, extra: Partial<GoalLike> = {}): GoalLike {
    return {
        _id: id,
        name: `Goal ${id}`,
        icon: "laptop",
        target: 2000,
        deadline: "2027-03-01",
        saved: 400,
        savedConfirmed: 300,
        savedEstimated: 100,
        checkpoint: "2026-12-01",
        state: "short",
        projected: 1500,
        gap: 500,
        reachDate: "2027-04-10",
        daysLeft: 61,
        weeklyAllowance: 80,
        ways: [],
        suggestions: [{ kind: "skip_weekly" }],
        stillToFind: 200,
        moveTo: "2027-04-10",
        perPay: 95,
        notYet: false,
        ...extra,
    };
}
function done(id: string): FinishedLike {
    return { _id: id, name: `Old ${id}`, icon: null, target: 100, saved: 100, deadline: "2026-11-01", closedAt: "2026-11-02T00:00:00.000Z", outcome: "spent", reached: true };
}
const data = (goals: GoalLike[], finished: FinishedLike[] = []): GoalsDataLike => ({ goals, finished, summary: { x: 1 } });
const ids = (l: { _id: string }[] | undefined) => (l ?? []).map((g) => g._id);

test("days until a date, across months and years", () => {
    assert.equal(daysUntil("2026-12-31", TODAY), 1);
    assert.equal(daysUntil("2027-03-01", TODAY), 61);
    assert.equal(daysUntil("2026-12-29", TODAY), -1);
});

test("a new goal shows what was typed and nothing worked out", () => {
    const g = newGoalStandIn({ name: "Trip", target: 1500, deadline: "2027-06-30", saved: 250.004, icon: "plane" }, "c_abc_123", TODAY);
    assert.equal(g._id, "temp-c_abc_123");
    assert.equal(g.clientId, "c_abc_123");
    assert.equal(g.name, "Trip");
    assert.equal(g.icon, "plane");
    assert.equal(g.target, 1500);
    assert.equal(g.saved, 250);
    assert.equal(g.savedConfirmed, 250);
    assert.equal(g.deadline, "2027-06-30");
    assert.equal(g.updating, true);
    assert.equal(g.perPay, null, "no guessed 'each pay'");
    assert.deepEqual(g.suggestions, []);
    assert.equal(g.moveTo, null);
    assert.equal(isUpdating(g), true);
});

test("a new goal with nothing put aside yet starts at $0", () => {
    const g = newGoalStandIn({ name: "Car", target: 5000, deadline: "2027-12-01" }, "c1", TODAY);
    assert.equal(g.saved, 0);
    assert.equal(g.icon, null);
});

test("an edit changes the typed fields; a new amount or date waits for the server", () => {
    const old = goal("a");
    const renamed = editedGoal(old, { name: "MacBook", icon: "school" }, TODAY);
    assert.equal(renamed.name, "MacBook");
    assert.equal(renamed.icon, "school");
    assert.equal(renamed.updating, undefined, "a new name changes nothing worked out");

    const moved = editedGoal(old, { deadline: "2027-04-10" }, TODAY);
    assert.equal(moved.deadline, "2027-04-10");
    assert.equal(moved.daysLeft, 101);
    assert.equal(moved.updating, true);

    const lowered = editedGoal(old, { target: 1500 }, TODAY);
    assert.equal(lowered.target, 1500);
    assert.equal(lowered.updating, true);
    assert.equal(old.target, 2000, "the old goal isn't changed");
});

test("'Not yet' on its own shows at once and needs no new figures", () => {
    const g = editedGoal(goal("a", { state: "reached" }), { notYet: true }, TODAY);
    assert.equal(g.notYet, true);
    assert.equal(g.updating, undefined);
});

test("'Update what I have' makes the typed amount the starting point", () => {
    const g = savedGoal(goal("a"), 900, TODAY);
    assert.equal(g.saved, 900);
    assert.equal(g.savedConfirmed, 900);
    assert.equal(g.savedEstimated, 0);
    assert.equal(g.checkpoint, TODAY);
    assert.equal(g.updating, true);
});

test("'More time' shows the new date", () => {
    const g = moreTimeGoal(goal("a", { state: "past", deadline: "2026-12-01", daysLeft: -29 }), "2027-02-01", TODAY);
    assert.equal(g.deadline, "2027-02-01");
    assert.equal(g.daysLeft, 33);
    assert.equal(g.updating, true);
    assert.equal(g.saved, 400, "it keeps what it has");
});

test("closing a goal makes a Finished goals row from what the phone knows", () => {
    const f = finishedFrom(goal("a"), true, "2026-12-30T10:00:00.000Z");
    assert.deepEqual(f, {
        _id: "a",
        name: "Goal a",
        icon: "laptop",
        target: 2000,
        saved: 400,
        deadline: "2027-03-01",
        closedAt: "2026-12-30T10:00:00.000Z",
        outcome: "kept",
        reached: false,
        updating: true,
    });
    assert.equal(finishedFrom(goal("b", { saved: 2000 }), false, "x").outcome, "spent");
    assert.equal(finishedFrom(goal("b", { saved: 2000 }), false, "x").reached, true);
});

test("adding, changing and taking off a goal, then putting it back", () => {
    const d = data([goal("a"), goal("b"), goal("c")]);
    const changed = patchGoal(d, "b", goal("b", { name: "New" }));
    assert.deepEqual(ids(changed.data.goals), ["a", "b", "c"]);
    assert.equal(changed.data.goals[1].name, "New");
    assert.equal(d.goals[1].name, "Goal b", "the old data isn't changed");
    assert.deepEqual(changed.data.summary, { x: 1 }, "the summary is kept");

    const gone = patchGoal(d, "b", null);
    assert.deepEqual(ids(gone.data.goals), ["a", "c"]);
    assert.deepEqual(ids(restore(gone.data, [gone.before]).goals), ["a", "b", "c"], "back in its place");

    const added = patchGoal(d, "temp-x", goal("temp-x"));
    assert.deepEqual(ids(added.data.goals), ["a", "b", "c", "temp-x"]);
    assert.deepEqual(ids(restore(added.data, [added.before]).goals), ["a", "b", "c"], "the stand-in goes");
});

test("a failed save puts back only its own goal, leaving other saves", () => {
    const d = data([goal("a"), goal("b")]);
    const mine = patchGoal(d, "a", goal("a", { target: 999, updating: true }));
    // Another save changes b meanwhile
    const other = patchGoal(mine.data, "b", goal("b", { name: "Other" }));
    const out = restore(other.data, [mine.before]);
    assert.equal(out.goals[0].target, 2000);
    assert.equal(out.goals[0].updating, undefined);
    assert.equal(out.goals[1].name, "Other");
});

test("closing moves a goal to the top of Finished goals; a failed close puts it back", () => {
    const d = data([goal("a"), goal("b")], [done("old")]);
    const a = patchGoal(d, "a", null);
    const b = patchFinished(a.data, "a", finishedFrom(d.goals[0], false, "now"), 0);
    assert.deepEqual(ids(b.data.goals), ["b"]);
    assert.deepEqual(ids(b.data.finished), ["a", "old"]);
    const back = restore(b.data, [a.before], [b.before]);
    assert.deepEqual(ids(back.goals), ["a", "b"]);
    assert.deepEqual(ids(back.finished), ["old"]);
});

test("deleting a finished goal and putting it back", () => {
    const d = data([goal("a")], [done("x"), done("y"), done("z")]);
    const a = patchGoal(d, "y", null);
    const b = patchFinished(a.data, "y", null);
    assert.equal(a.data.goals, d.goals, "nothing to change in open goals: same list");
    assert.deepEqual(ids(b.data.finished), ["x", "z"]);
    assert.deepEqual(ids(restore(b.data, [a.before], [b.before]).finished), ["x", "y", "z"]);
});

test("finding a new goal by the phone's tag after a save got no answer", () => {
    assert.equal(hasTag(data([goal("a", { clientId: "c1" })]), "c1"), true);
    assert.equal(hasTag(data([goal("temp-c1", { clientId: "c1" })]), "c1"), false, "the stand-in itself doesn't count");
    assert.equal(hasTag(data([goal("a")]), "c1"), false);
    assert.equal(hasTag(undefined, "c1"), false);
});

test("which goals are still saving", () => {
    assert.equal(isUpdating(goal("a")), false);
    assert.equal(isUpdating(goal("a", { updating: true })), true);
    assert.equal(isUpdating(goal("temp-c1")), true);
    assert.equal(isUpdating({ ...done("x"), updating: true }), true);
});
