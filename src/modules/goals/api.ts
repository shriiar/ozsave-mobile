// src/modules/goals/api.ts
// Savings goals ("save $2,000 for a MacBook by 1 March"). The server works out where each one is
// heading from your pay, bills and usual spending; the app only shows it.
import { QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../lib/api";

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

export type GoalPayload = { name: string; target: number; deadline: string; saved?: number; icon?: string | null; notYet?: boolean };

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

function useGoalMutation<V>(fn: (v: V) => Promise<unknown>) {
    const queryClient = useQueryClient();
    // The sheet closes as soon as the server has saved; goals reload behind it
    return useMutation({ mutationFn: fn, onSuccess: () => { void invalidateGoals(queryClient); } });
}

export const useAddGoal = () => useGoalMutation((p: GoalPayload) => GoalsApi.add(p));
export const useEditGoal = () => useGoalMutation((v: { id: string; payload: Partial<GoalPayload> }) => GoalsApi.edit(v.id, v.payload));
/** "Update what I have" */
export const useSetSaved = () => useGoalMutation((v: { id: string; amount: number }) => GoalsApi.setSaved(v.id, v.amount));
export const useMoreTime = () => useGoalMutation((v: { id: string; deadline: string }) => GoalsApi.moreTime(v.id, v.deadline));
export const useCloseGoal = () => useGoalMutation((v: { id: string; kept: boolean }) => GoalsApi.close(v.id, v.kept));
export const useDeleteGoal = () => useGoalMutation((id: string) => GoalsApi.remove(id));
