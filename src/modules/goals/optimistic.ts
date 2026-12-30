// src/modules/goals/optimistic.ts
// Goal saves that show at once: the phone changes its copy of the goals the moment Save is tapped and the
// server saves behind. Almost everything on a goal card is worked out by the server (on track / short,
// "put aside $95 each pay", ways to close the gap), so a goal the phone has just changed is marked
// `updating`: the card shows what was typed (name, icon, amount, date, what you have) and "Updating…" in
// place of the worked-out lines, never a guess. The server's answer replaces it, and the mark with it.
// No React or app imports here, so it can be tested on its own (tests/optimistic/goals.test.ts).
import { TEMP_ID_PREFIX } from "../../lib/optimisticSave";

/** The parts of a goal (see Goal in ./api) these helpers touch */
export type GoalLike = {
    _id: string;
    name: string;
    icon: string | null;
    target: number;
    deadline: string;
    saved: number;
    savedConfirmed: number;
    savedEstimated: number;
    checkpoint: string;
    state: "reached" | "on_track" | "tight" | "short" | "past";
    projected: number;
    gap: number;
    reachDate: string | null;
    daysLeft: number;
    weeklyAllowance: number;
    ways: unknown[];
    suggestions?: unknown[];
    stillToFind: number;
    moveTo?: string | null;
    perPay?: number | null;
    paysLeft?: number;
    notYet?: boolean;
    clientId?: string | null;
    /** Phone only: changed here and still waiting for the server's figures */
    updating?: boolean;
};

/** A closed goal (see FinishedGoal in ./api) */
export type FinishedLike = {
    _id: string;
    name: string;
    icon: string | null;
    target: number;
    saved: number;
    deadline: string;
    closedAt: string;
    outcome: "spent" | "kept" | null;
    reached: boolean;
    updating?: boolean;
};

export type GoalsDataLike<G extends GoalLike = GoalLike, F extends FinishedLike = FinishedLike> = {
    goals: G[];
    finished?: F[];
    summary?: unknown;
};

export type NewGoalInput = { name: string; target: number; deadline: string; saved?: number; icon?: string | null };
export type GoalChange = { name?: string; target?: number; deadline?: string; icon?: string | null; notYet?: boolean };

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Whole days from today to a 'YYYY-MM-DD' day (negative once it's passed) */
export function daysUntil(ymd: string, todayYmd: string): number {
    const [y1, m1, d1] = todayYmd.split("-").map(Number);
    const [y2, m2, d2] = ymd.split("-").map(Number);
    return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

/**
 * A new goal's card until the server has it: what was typed, nothing worked out. Its state is only a
 * stand-in so it sorts among the others; the card shows "Updating…" instead.
 */
export function newGoalStandIn(input: NewGoalInput, clientId: string, todayYmd: string): GoalLike {
    const saved = round2(Math.max(0, Number(input.saved) || 0));
    return {
        _id: TEMP_ID_PREFIX + clientId,
        clientId,
        name: input.name,
        icon: input.icon ?? null,
        target: round2(Number(input.target) || 0),
        deadline: input.deadline,
        saved,
        savedConfirmed: saved,
        savedEstimated: 0,
        checkpoint: todayYmd,
        state: "on_track",
        projected: 0,
        gap: 0,
        reachDate: null,
        daysLeft: daysUntil(input.deadline, todayYmd),
        weeklyAllowance: 0,
        ways: [],
        suggestions: [],
        stillToFind: 0,
        moveTo: null,
        perPay: null,
        notYet: false,
        updating: true,
    };
}

/**
 * A goal after an edit. Name, icon, amount and date are what was typed; a new amount or date changes
 * everything the server works out, so it's marked updating. "Not yet" on its own changes nothing worked
 * out (only which buttons show), so it isn't.
 */
export function editedGoal<G extends GoalLike>(old: G, change: GoalChange, todayYmd: string): G {
    const next: G = { ...old };
    if (change.name !== undefined) next.name = change.name;
    if (change.icon !== undefined) next.icon = change.icon;
    if (change.target !== undefined) next.target = round2(change.target);
    if (change.deadline !== undefined) {
        next.deadline = change.deadline;
        next.daysLeft = daysUntil(change.deadline, todayYmd);
    }
    if (change.notYet !== undefined) next.notYet = change.notYet;
    const figuresChange = change.target !== undefined || change.deadline !== undefined;
    if (figuresChange) next.updating = true;
    return next;
}

/** "Update what I have": the typed amount is the new starting point; the rest is worked out again */
export function savedGoal<G extends GoalLike>(old: G, amount: number, todayYmd: string): G {
    const saved = round2(Math.max(0, amount));
    return { ...old, saved, savedConfirmed: saved, savedEstimated: 0, checkpoint: todayYmd, updating: true };
}

/** "More time": the new date; it keeps what it has and the server works out the rest */
export function moreTimeGoal<G extends GoalLike>(old: G, deadline: string, todayYmd: string): G {
    return { ...old, deadline, daysLeft: daysUntil(deadline, todayYmd), updating: true };
}

/** A goal being closed, as a "Finished goals" row with what the phone knows */
export function finishedFrom(old: GoalLike, kept: boolean, nowIso: string): FinishedLike {
    return {
        _id: old._id,
        name: old.name,
        icon: old.icon,
        target: old.target,
        saved: old.saved,
        deadline: old.deadline,
        closedAt: nowIso,
        outcome: kept ? "kept" : "spent",
        reached: old.saved >= old.target,
        updating: true,
    };
}

/* ---- changing the goals list and putting it back ---- */

/** Where a goal was before a change: put back on a failed save (row null = it wasn't there) */
export type Before<T> = { id: string; row: T | null; index: number };

/** Replace, add or remove (row null) the entry with this id. Same array back when nothing changes. */
export function setById<T extends { _id: string }>(list: T[], id: string, row: T | null, at?: number): T[] {
    const i = list.findIndex((x) => String(x._id) === String(id));
    if (i < 0) {
        if (!row) return list;
        const out = list.slice();
        const pos = at === undefined ? out.length : Math.max(0, Math.min(at, out.length));
        out.splice(pos, 0, row);
        return out;
    }
    const out = list.slice();
    if (row) out[i] = row;
    else out.splice(i, 1);
    return out;
}

export function beforeOf<T extends { _id: string }>(list: T[] | undefined, id: string): Before<T> {
    const i = (list ?? []).findIndex((x) => String(x._id) === String(id));
    return { id, row: i >= 0 ? (list as T[])[i] : null, index: i >= 0 ? i : (list ?? []).length };
}

/** Change one open goal (null takes it off). Returns the new data and what to put back. */
export function patchGoal<G extends GoalLike, D extends { goals: G[] }>(data: D, id: string, row: G | null): { data: D; before: Before<G> } {
    const before = beforeOf<G>(data.goals, id);
    return { data: { ...data, goals: setById<G>(data.goals, id, row) }, before };
}

/** Change one finished goal (null takes it off). Returns the new data and what to put back. */
export function patchFinished<F extends FinishedLike, D extends { finished?: F[] }>(
    data: D,
    id: string,
    row: F | null,
    at?: number,
): { data: D; before: Before<F> } {
    const before = beforeOf<F>(data.finished, id);
    return { data: { ...data, finished: setById<F>(data.finished ?? [], id, row, at) }, before };
}

/** Put back what a failed save changed, leaving everything else (other saves) as it is now */
export function restore<G extends GoalLike, F extends FinishedLike, D extends { goals: G[]; finished?: F[] }>(
    data: D,
    goals: Before<G>[] = [],
    finished: Before<F>[] = [],
): D {
    let g = data.goals;
    for (const b of goals) g = setById<G>(g, b.id, b.row, b.index);
    let f = data.finished ?? [];
    for (const b of finished) f = setById<F>(f, b.id, b.row, b.index);
    return { ...data, goals: g, finished: f };
}

/** Is this goal (open or finished) still waiting for the server? */
export const isUpdating = (g: { _id: string; updating?: boolean }) => !!g.updating || String(g._id).startsWith(TEMP_ID_PREFIX);

/** The goal added with this phone tag, if the server's list has it (after a save that got no answer) */
export const hasTag = (data: GoalsDataLike | undefined, tag: string) =>
    !!data?.goals?.some((g) => g.clientId === tag && !String(g._id).startsWith(TEMP_ID_PREFIX));
