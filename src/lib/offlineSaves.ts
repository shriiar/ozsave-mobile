// src/lib/offlineSaves.ts
// Adding things with no internet (phase 4 of instant saves). New costs, income, bills and goals still show at
// once; with no internet they wait, kept on the phone with the rest of the app's saved data (so closing the
// app doesn't lose them), and are sent the moment the server answers again. Each carries the phone's tag
// (clientId), so if a send did reach the server but its answer got lost, sending it again doesn't add it
// twice. Editing and deleting still need the internet: they fail straight away with the usual banner.
import { useMemo } from "react";
import { useMutationState, type Mutation, type MutationKey, type QueryClient } from "@tanstack/react-query";
import { noAnswer } from "./optimisticSave";
import { showSaveFailed } from "./saveFailed";
import { CostApi, type AddCostPayload } from "../modules/cost/api";
import { BillingApi, type AddBillingPayload } from "../modules/billing/api";
import { IncomeApi, type AddIncomePayload } from "../modules/income/api";
import { GoalsApi, type GoalPayload } from "../modules/goals/api";
import { invalidateDashboard } from "../modules/dashboard/hooks/hook";

type OfflineAdd = {
    /** The save's key (the screen hooks use the same one) */
    key: readonly string[];
    send: (v: any) => Promise<unknown>;
    /** Names for the pill and the banner */
    names: (v: any) => string[];
    /** The phone's tags, to fade the rows still waiting */
    tags: (v: any) => string[];
    /** What to reload once a save brought back after a restart is done (or refused) */
    reload: (qc: QueryClient) => Promise<unknown>;
    /** "cost", "bill"… for "Couldn't save your cost" when there's no name */
    noun: string;
};

const ADDS: OfflineAdd[] = [
    {
        key: ["cost-save", "add"],
        send: (v: AddCostPayload) => CostApi.addCost(v),
        names: (v: AddCostPayload) => (v?.costs ?? []).map((c) => c.name ?? ""),
        tags: (v: AddCostPayload) => (v?.costs ?? []).map((c) => String(c.clientId ?? "")).filter(Boolean),
        reload: (qc) => Promise.all([qc.invalidateQueries({ queryKey: ["costs-infinite"] }), invalidateDashboard(qc)]),
        noun: "cost",
    },
    {
        key: ["bill-save", "add"],
        send: (v: AddBillingPayload) => BillingApi.addBilling(v),
        names: (v: AddBillingPayload) => [v?.name ?? ""],
        tags: (v: AddBillingPayload) => [String((v as any)?.clientId ?? "")].filter(Boolean),
        reload: (qc) => Promise.all([qc.invalidateQueries({ queryKey: ["billings-infinite"] }), invalidateDashboard(qc)]),
        noun: "bill",
    },
    {
        key: ["income-save", "add"],
        send: (v: AddIncomePayload) => IncomeApi.addIncome(v),
        names: (v: AddIncomePayload) => [v?.name ?? ""],
        tags: (v: AddIncomePayload) => [String(v?.clientId ?? "")].filter(Boolean),
        reload: (qc) =>
            Promise.all([
                qc.invalidateQueries({ queryKey: ["incomes"] }),
                qc.invalidateQueries({ queryKey: ["incomes-infinite"] }),
                qc.invalidateQueries({ queryKey: ["income-overview"] }),
                invalidateDashboard(qc),
            ]),
        noun: "income",
    },
    {
        key: ["goal-save", "add"],
        send: (v: GoalPayload) => GoalsApi.add(v),
        names: (v: GoalPayload) => [v?.name ?? ""],
        tags: (v: GoalPayload) => [String(v?.clientId ?? "")].filter(Boolean),
        reload: (qc) => Promise.all([qc.invalidateQueries({ queryKey: ["goals"] }), invalidateDashboard(qc)]),
        noun: "goal",
    },
];

const sameKey = (a: MutationKey | undefined, b: readonly string[]) =>
    !!a && a.length === b.length && a.every((x, i) => x === b[i]);
const addFor = (key: MutationKey | undefined) => ADDS.find((a) => sameKey(key, a.key));

/** Keep trying while there's no answer (paused while offline); a refusal from the server stops at once */
const keepTrying = (count: number, err: unknown) => noAnswer(err) && count < 30;

/** Saves brought back after the app was closed: their screen isn't there to tidy up, so this does */
const restored = new WeakSet<Mutation<any, any, any, any>>();

/**
 * Call once, before the saved data is loaded: tells React Query how to send each kind of add (so a save
 * brought back after a restart can be sent) and that adds wait for the internet. Everything else is sent
 * straight away and fails with no internet, as before.
 */
export function registerOfflineSaves(qc: QueryClient) {
    qc.setDefaultOptions({
        ...qc.getDefaultOptions(),
        // Edits, deletes and loading don't wait for the internet (an edit with no internet fails at once)
        queries: { ...qc.getDefaultOptions().queries, networkMode: "always" },
        mutations: { ...qc.getDefaultOptions().mutations, networkMode: "always" },
    });
    for (const a of ADDS) {
        qc.setMutationDefaults(a.key, {
            mutationFn: a.send,
            networkMode: "online",
            retry: keepTrying,
            retryDelay: (n) => Math.min(1000 * 2 ** n, 15000),
        });
    }
    qc.getMutationCache().subscribe((e) => {
        if (e.type !== "updated" || !restored.has(e.mutation)) return;
        const t = e.action.type;
        if (t !== "success" && t !== "error") return;
        restored.delete(e.mutation);
        const a = addFor(e.mutation.options.mutationKey);
        if (!a) return;
        // The lists still have the row shown while it waited: the server's copy replaces it (or drops it)
        void a.reload(qc);
        if (t === "error") {
            const names = a.names(e.mutation.state.variables).filter(Boolean);
            const what = names.length === 1 ? names[0] : names.length > 1 ? `${names.length} ${a.noun}s` : `your ${a.noun}`;
            showSaveFailed(`Couldn't save ${what}`, (e.action as any).error);
        }
    });
}

/** Which saves are kept on the phone with the app's data: adds still waiting (or on their way) */
export const shouldKeepSave = (m: Mutation<any, any, any, any>) =>
    m.state.status === "pending" && !!addFor(m.options.mutationKey);

/**
 * After the saved data is loaded: send the adds that were still waiting when the app closed. With no
 * internet they wait again (and are sent when it's back); the screens show them as waiting meanwhile.
 */
export function resumeWaitingSaves(qc: QueryClient) {
    for (const m of qc.getMutationCache().getAll()) {
        if (m.state.status !== "pending" || !addFor(m.options.mutationKey)) continue;
        restored.add(m);
        void m.continue().catch(() => {});
    }
}

/**
 * The adds of one kind ("cost-save", "bill-save"…) waiting for the internet: their names (for "No
 * internet: 2 waiting to send") and their tags (to fade those rows, "Waiting for internet").
 */
export function useWaitingSaves(prefix: string) {
    const key = [prefix, "add"];
    const vars = useMutationState({
        filters: { mutationKey: key, exact: true, status: "pending", predicate: (m) => m.state.isPaused },
        select: (m) => m.state.variables,
    });
    return useMemo(() => {
        const a = addFor(key);
        const names = a ? vars.flatMap((v) => a.names(v)) : [];
        const tags = new Set(a ? vars.flatMap((v) => a.tags(v)) : []);
        return { count: names.length, names, tags };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [vars, prefix]);
}

/** The pill's words while things wait: "No internet: 2 waiting to send" */
export const waitingText = (count: number) => (count > 0 ? `No internet: ${count} waiting to send` : null);
