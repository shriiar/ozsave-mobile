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
    /** The lists that show it while it waits (they're reloaded once it's sent) */
    lists: string[][];
    /** "cost", "bill"… for "Couldn't save your cost" when there's no name */
    noun: string;
};

const ADDS: OfflineAdd[] = [
    {
        key: ["cost-save", "add"],
        send: (v: AddCostPayload) => CostApi.addCost(v),
        names: (v: AddCostPayload) => (v?.costs ?? []).map((c) => c.name ?? ""),
        tags: (v: AddCostPayload) => (v?.costs ?? []).map((c) => String(c.clientId ?? "")).filter(Boolean),
        lists: [["costs-infinite"]],
        noun: "cost",
    },
    {
        key: ["bill-save", "add"],
        send: (v: AddBillingPayload) => BillingApi.addBilling(v),
        names: (v: AddBillingPayload) => [v?.name ?? ""],
        tags: (v: AddBillingPayload) => [String((v as any)?.clientId ?? "")].filter(Boolean),
        lists: [["billings-infinite"]],
        noun: "bill",
    },
    {
        key: ["income-save", "add"],
        send: (v: AddIncomePayload) => IncomeApi.addIncome(v),
        names: (v: AddIncomePayload) => [v?.name ?? ""],
        tags: (v: AddIncomePayload) => [String(v?.clientId ?? "")].filter(Boolean),
        lists: [["incomes"], ["incomes-infinite"], ["income-overview"]],
        noun: "income",
    },
    {
        key: ["goal-save", "add"],
        send: (v: GoalPayload) => GoalsApi.add(v),
        names: (v: GoalPayload) => [v?.name ?? ""],
        tags: (v: GoalPayload) => [String(v?.clientId ?? "")].filter(Boolean),
        lists: [["goals"]],
        noun: "goal",
    },
];

const sameKey = (a: MutationKey | undefined, b: readonly string[]) =>
    !!a && a.length === b.length && a.every((x, i) => x === b[i]);
const addFor = (key: MutationKey | undefined) => ADDS.find((a) => sameKey(key, a.key));
const startsWith = (key: readonly unknown[], prefix: string[]) => prefix.every((x, i) => key[i] === x);

/** What to reload once a save brought back after a restart is done (or refused) */
const reload = (qc: QueryClient, a: OfflineAdd) =>
    Promise.all([...a.lists.map((queryKey) => qc.invalidateQueries({ queryKey })), invalidateDashboard(qc)]);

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
        void reload(qc, a);
        if (t === "error") {
            const names = a.names(e.mutation.state.variables).filter(Boolean);
            const what = names.length === 1 ? names[0] : names.length > 1 ? `${names.length} ${a.noun}s` : `your ${a.noun}`;
            showSaveFailed(`Couldn't save ${what}`, (e.action as any).error);
        }
    });
    /**
     * Opening the app with something still waiting: the lists reload as the screens open, and the server
     * doesn't have it yet, so it would drop out of the list for a moment until it's sent. While such a save
     * is on its way, those reloads are stopped (the list stays as it was, row included); once it's sent the
     * lists reload anyway (above).
     */
    qc.getQueryCache().subscribe((e) => {
        // Only lists with something to show: a first load is never held (it would spin instead)
        if (e.type !== "updated" || e.action.type !== "fetch" || e.query.state.data === undefined) return;
        const key = e.query.queryKey;
        const holding = qc
            .getMutationCache()
            .getAll()
            .some((m) => restored.has(m) && m.state.status === "pending" && !!addFor(m.options.mutationKey)?.lists.some((p) => startsWith(key, p)));
        // Next tick: the reload has only just been asked for and isn't running yet
        if (holding) setTimeout(() => void e.query.cancel({ revert: true }), 0);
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

/**
 * Before logging out: what was added with no internet and not sent yet is lost on logging out (it can't be
 * sent for someone else). Says so, or null when nothing is waiting.
 */
export function unsentWarning(qc: QueryClient): string | null {
    let count = 0;
    for (const m of qc.getMutationCache().getAll()) {
        const a = m.state.status === "pending" ? addFor(m.options.mutationKey) : undefined;
        if (a) count += Math.max(1, a.names(m.state.variables).length);
    }
    if (!count) return null;
    return count === 1
        ? "1 thing you added with no internet hasn't been sent yet. If you log out now, it'll be lost."
        : `${count} things you added with no internet haven't been sent yet. If you log out now, they'll be lost.`;
}

/** The pill's words while things wait: "No internet: 2 waiting to send" */
export const waitingText = (count: number) => (count > 0 ? `No internet: ${count} waiting to send` : null);
