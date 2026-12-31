// src/modules/goals/api.ts
// Savings goals ("save $2,000 for a MacBook by 1 March"). The server works out where each one is
// heading from your pay, bills and usual spending; the app only shows it.
import { QueryClient, useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import React from "react";
import { apiRequest } from "../../lib/api";
import { newClientId } from "../../lib/optimisticSave";
import {
    editedGoal,
    finishedFrom,
    moreTimeGoal,
    newGoalStandIn,
    patchFinished,
    patchGoal,
    restore,
    savedGoal,
    setById,
    type Before,
} from "./optimistic";

type ApiEnvelope<T> = { statusCode: number; message: string; data: T };

export type GoalState = "reached" | "on_track" | "tight" | "short" | "past";

export type Goal = {
    _id: string;
    name: string;
    icon: string | null;
    target: number;
    /** 'YYYY-MM-DD' */
    deadline: string;
    /** Put aside for it now: what you last told us, plus what's come in since (never taken back) */
    saved: number;
    savedConfirmed: number;
    /** The part since then */
    savedEstimated: number;
    /** The day you last told us what you have ("Update what I have") */
    checkpoint: string;
    state: GoalState;
    /** What it should come to by the deadline */
    projected: number;
    gap: number;
    reachDate: string | null;
    daysLeft: number;
    weeklyAllowance: number;
    /** Old halving suggestions: the server now always sends none */
    ways: { category: string; weekly: number; saves: number }[];
    /** Short goals: real things to skip, from their own spending pattern (at most 3, biggest first) */
    suggestions?: GoalSuggestion[];
    stillToFind: number;
    /** Short: a date that gets it there without making another goal short (null if there isn't one) */
    moveTo?: string | null;
    /** Put this much aside from each pay to get there by its date (null with no pay before then) */
    perPay?: number | null;
    paysLeft?: number;
    /** Reached, and they said "Not yet" (not bought): stop asking */
    notYet?: boolean;
    /** The phone's tag when this phone added it */
    clientId?: string | null;
    /** Phone only: changed here, waiting for the server's figures (the card says "Updating…") */
    updating?: boolean;
};

/** skip_weekly: "Skip 1 Uber Eats a week" · one_fewer: "One fewer trip before 3 Mar" */
export type GoalSuggestion = {
    kind: "skip_weekly" | "one_fewer";
    category: string;
    /** Only when one name clearly repeats ("Uber Eats") */
    name: string | null;
    /** What one usually costs them */
    each: number;
    /** What it adds by the goal's date */
    saves: number;
};

/** A goal the person closed: shown under "Finished goals" */
export type FinishedGoal = {
    _id: string;
    name: string;
    icon: string | null;
    target: number;
    /** What it had when closed */
    saved: number;
    deadline: string;
    closedAt: string;
    /** spent: they used the money; kept: they still had it (it went to their other goals) */
    outcome: "spent" | "kept" | null;
    reached: boolean;
    /** Phone only: just closed here, waiting for the server */
    updating?: boolean;
};

export type GoalsResponse = {
    /** Goals still going (including ones whose date passed, waiting for "more time" or "close") */
    goals: Goal[];
    /** Closed goals, latest first */
    finished?: FinishedGoal[];
    summary: {
        weeklyAllowance: number | null;
        usualWeeklySpend: number;
        /** Usual spending outside bills: your typical week of the last 12 */
        spending?: {
            status?: "learning" | "building" | "solid" | "stale";
            weekly: number;
            low?: number | null;
            high?: number | null;
            nowAndThenWeekly?: number;
            /** What goals plan with: the top of the usual week plus now-and-then spending */
            planWeekly?: number;
            weeksUsed: number;
        };
        /** Paydays that passed without being confirmed; `counted` while still in the forecast (7 days) */
        unconfirmedIncome?: UnconfirmedIncome[];
        historyDays: number;
        confidence: "low" | "normal";
    } | null;
};

export type UnconfirmedIncome = { _id: string; name: string | null; date: string; amount: number; counted: boolean };

export type GoalPayload = {
    name: string;
    target: number;
    deadline: string;
    saved?: number;
    icon?: string | null;
    notYet?: boolean;
    /** The phone's own tag for a new goal: sent again, the server doesn't add it twice */
    clientId?: string;
};

export const GoalsApi = {
    list: () => apiRequest<ApiEnvelope<GoalsResponse>>("GET", "/goals").then((r) => r.data),
    add: (p: GoalPayload) => apiRequest<ApiEnvelope<Goal>>("POST", "/goals", p).then((r) => r.data),
    edit: (id: string, p: Partial<GoalPayload>) => apiRequest<ApiEnvelope<Goal>>("PUT", `/goals/${id}`, p).then((r) => r.data),
    setSaved: (id: string, amount: number) => apiRequest<ApiEnvelope<Goal>>("POST", `/goals/${id}/saved`, { amount }).then((r) => r.data),
    /** "Give me more time": a new date; it keeps what it has and collects again from today */
    moreTime: (id: string, deadline: string) => apiRequest<ApiEnvelope<Goal>>("POST", `/goals/${id}/more-time`, { deadline }).then((r) => r.data),
    /** "Close this goal". kept: they still have the money (it goes to their other goals) */
    close: (id: string, kept: boolean) => apiRequest<ApiEnvelope<FinishedGoal>>("POST", `/goals/${id}/close`, { kept }).then((r) => r.data),
    remove: (id: string) => apiRequest<ApiEnvelope<{ _id: string }>>("DELETE", `/goals/${id}`).then((r) => r.data),
};

export const GOALS_KEY = ["goals"] as const;

export function useGoals() {
    return useQuery({
        queryKey: GOALS_KEY,
        queryFn: GoalsApi.list,
        placeholderData: (prev) => prev,
        staleTime: 60 * 1000,
        retry: 1,
    });
}

/** Costs, income and bills all change where goals are heading */
export function invalidateGoals(queryClient: QueryClient) {
    return queryClient.invalidateQueries({ queryKey: GOALS_KEY, refetchType: "active" });
}

/** Every goal save, so screens can tell one is on its way */
export const GOAL_MUTATION_KEY = ["goal-save"] as const;

/** Today on the phone, 'YYYY-MM-DD' (goal dates are the person's own days) */
function todayYmd() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** What a failed save puts back */
type Undo = { goals: Before<Goal>[]; finished: Before<FinishedGoal>[] };
type Applied = { data: GoalsResponse; goals?: Before<Goal>[]; finished?: Before<FinishedGoal>[] };

/**
 * Goal saves show at once: `apply` changes the phone's copy of the goals the moment Save is tapped (the
 * changed goal marked `updating`, so its card shows "Updating…" for what the server works out), the server
 * saves behind, and `settle` puts the server's answer in. A failed save puts back only what it changed;
 * the caller says so (a banner with Try again). Goals reload once no other goal save is on its way, since
 * one goal's change moves the others (money goes to the soonest goal first).
 */
function useInstantGoalMutation<V, R>(
    kind: string,
    fn: (v: V) => Promise<R>,
    apply: (data: GoalsResponse, v: V, today: string) => Applied,
    settle?: (data: GoalsResponse, res: R, v: V, ctx: Undo & { extra?: string }) => GoalsResponse,
) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationKey: [...GOAL_MUTATION_KEY, kind],
        mutationFn: fn,
        onMutate: async (v: V): Promise<Undo> => {
            // A reload already on its way would come back without this change
            await queryClient.cancelQueries({ queryKey: GOALS_KEY });
            const data = queryClient.getQueryData<GoalsResponse>(GOALS_KEY);
            if (!data) return { goals: [], finished: [] };
            const r = apply(data, v, todayYmd());
            if (r.data !== data) queryClient.setQueryData(GOALS_KEY, r.data);
            return { goals: r.goals ?? [], finished: r.finished ?? [] };
        },
        onSuccess: (res, v, ctx) => {
            if (!settle || !ctx) return;
            const data = queryClient.getQueryData<GoalsResponse>(GOALS_KEY);
            if (data) queryClient.setQueryData(GOALS_KEY, settle(data, res, v, ctx));
        },
        onError: (_err, _v, ctx) => {
            const data = queryClient.getQueryData<GoalsResponse>(GOALS_KEY);
            if (data && ctx) queryClient.setQueryData(GOALS_KEY, restore(data, ctx.goals, ctx.finished));
        },
        onSettled: () => {
            if (queryClient.isMutating({ mutationKey: GOAL_MUTATION_KEY }) > 1) return;
            void invalidateGoals(queryClient);
        },
    });
}

const findGoal = (data: GoalsResponse, id: string) => data.goals.find((g) => String(g._id) === String(id));

/** The server's goal in place of the phone's (same id, or the stand-in for a new one) */
function putServerGoal(data: GoalsResponse, standInId: string, res: Goal | undefined): GoalsResponse {
    if (!res?._id) return data;
    const without = standInId !== res._id ? setById(data.goals, standInId, null) : data.goals;
    return { ...data, goals: setById(without, res._id, res) };
}

/** A new goal: its card shows at once (stand-in id, the phone's tag) */
export const useAddGoal = () =>
    useInstantGoalMutation(
        "add",
        (p: GoalPayload) => GoalsApi.add(p),
        (data, p, today) => {
            const standIn = newGoalStandIn(p, p.clientId ?? newClientId(), today) as unknown as Goal;
            const r = patchGoal(data, standIn._id, standIn);
            // Put back = take the stand-in off
            return { data: r.data, goals: [{ id: standIn._id, row: null, index: 0 }] };
        },
        (data, res, _p, ctx) => putServerGoal(data, ctx.goals[0]?.id ?? "", res),
    );

/**
 * Edit a goal: name, amount, date, icon, "Not yet", and (from the edit sheet) what you have for it. One
 * save, so the two server calls go in order while the card changes at once.
 */
export const useEditGoal = () =>
    useInstantGoalMutation(
        "edit",
        async (v: { id: string; payload: Partial<GoalPayload>; saved?: number; name?: string; lowering?: boolean }) => {
            let res: Goal | undefined;
            const hasPayload = Object.keys(v.payload).length > 0;
            // What you have can never be more than the goal, at any step. Lowering both: "Have now" goes first
            // (the old goal is bigger than either); otherwise the goal goes first.
            const savedFirst = v.saved !== undefined && !!v.lowering;
            if (savedFirst) res = await GoalsApi.setSaved(v.id, v.saved!);
            if (hasPayload) res = await GoalsApi.edit(v.id, v.payload);
            // "Have now" changed: it becomes the new starting point
            if (v.saved !== undefined && !savedFirst) res = await GoalsApi.setSaved(v.id, v.saved);
            return res;
        },
        (data, v, today) => {
            const old = findGoal(data, v.id);
            if (!old) return { data };
            let next = editedGoal(old, v.payload, today);
            if (v.saved !== undefined) next = savedGoal(next, v.saved, today);
            const r = patchGoal(data, v.id, next);
            return { data: r.data, goals: [r.before] };
        },
        (data, res, v) => putServerGoal(data, v.id, res),
    );

/** "Update what I have" */
export const useSetSaved = () =>
    useInstantGoalMutation(
        "saved",
        (v: { id: string; amount: number }) => GoalsApi.setSaved(v.id, v.amount),
        (data, v, today) => {
            const old = findGoal(data, v.id);
            if (!old) return { data };
            const r = patchGoal(data, v.id, savedGoal(old, v.amount, today));
            return { data: r.data, goals: [r.before] };
        },
        (data, res, v) => putServerGoal(data, v.id, res),
    );

/** "Give me more time": the new date shows at once */
export const useMoreTime = () =>
    useInstantGoalMutation(
        "more-time",
        (v: { id: string; deadline: string }) => GoalsApi.moreTime(v.id, v.deadline),
        (data, v, today) => {
            const old = findGoal(data, v.id);
            if (!old) return { data };
            const r = patchGoal(data, v.id, moreTimeGoal(old, v.deadline, today));
            return { data: r.data, goals: [r.before] };
        },
        (data, res, v) => putServerGoal(data, v.id, res),
    );

/** "Close this goal": it leaves the list at once and shows under Finished goals */
export const useCloseGoal = () =>
    useInstantGoalMutation(
        "close",
        (v: { id: string; kept: boolean }) => GoalsApi.close(v.id, v.kept),
        (data, v) => {
            const old = findGoal(data, v.id);
            if (!old) return { data };
            const a = patchGoal<Goal, GoalsResponse>(data, v.id, null);
            const b = patchFinished<FinishedGoal, GoalsResponse>(a.data, v.id, finishedFrom(old, v.kept, new Date().toISOString()) as FinishedGoal, 0);
            return { data: b.data, goals: [a.before], finished: [b.before] };
        },
        (data, res, v) => (res?._id ? { ...data, finished: setById(data.finished ?? [], v.id, res) } : data),
    );

/** Delete a goal (open or finished): it goes at once */
export const useDeleteGoal = () =>
    useInstantGoalMutation(
        "delete",
        (id: string) => GoalsApi.remove(id),
        (data, id) => {
            const a = patchGoal<Goal, GoalsResponse>(data, id, null);
            const b = patchFinished<FinishedGoal, GoalsResponse>(a.data, id, null);
            return { data: b.data, goals: [a.before], finished: [b.before] };
        },
    );

/** Ids of goals (open or finished) with a save still on its way: they can't be opened until it's done */
export function useGoalsSaving(): Set<string> {
    const ids = useMutationState({
        filters: { mutationKey: GOAL_MUTATION_KEY, status: "pending" },
        select: (m) => {
            const v = m.state.variables as { id?: string } | string | undefined;
            return typeof v === "string" ? v : v?.id ?? "";
        },
    });
    const key = ids.filter(Boolean).sort().join("|");
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return React.useMemo(() => new Set(key ? key.split("|") : []), [key]);
}
