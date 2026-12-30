import { useEffect, useMemo } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";

import { invalidateDashboard } from "../../dashboard/hooks/hook";
import { useScreenActive } from "../../../hooks/useScreenActive";

import {
  AddIncomePayload,
  EditIncomePayload,
  FullIncome,
  GetIncomesCursorParams,
  GetIncomesParams,
  IncomeApi,
  PayApi,
  type IncomeOverview,
  type IncomeRow,
  type Pay,
  type PayPayload,
  type WaitingIncome,
} from "../api";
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
  withPay,
  withPayBack,
  withUpcoming,
  withWaitingBack,
  withoutPay,
  withoutProjected,
  withoutUpcoming,
  withoutWaiting,
  type IncomeListParams,
  type PayChange,
  type RemovedPay,
} from "../optimistic";
import { patchRow, findRow, type Infinite } from "../../../lib/patchInfinite";
import { patchCachedLists } from "../../../lib/optimisticSave";
import { saveStarted, logSaveTiming } from "../../../lib/saveTiming";

/** keep your existing useIncomes/useIncome if you still want them */
export function useInfiniteIncomes(params: Omit<GetIncomesCursorParams, "cursor">) {
  const queryClient = useQueryClient();
  const { isActiveScreen } = useScreenActive();

  const keyParams = useMemo(
    () => ({
      limit: params.limit ?? 10,
      status: params.status,
      source: params.source,
      incomeType: params.incomeType,
      from: params.from,
      to: params.to,
      sortBy: params.sortBy,
      sortOrder: params.sortOrder,
    }),
    [
      params.limit,
      params.status,
      params.source,
      params.incomeType,
      params.from,
      params.to,
      params.sortBy,
      params.sortOrder,
    ]
  );

  // Keep this in sync with `staleTime` below — react-query's own automatic
  // refetchOnMount fires whenever data is older than `staleTime`, on every
  // query re-subscription (e.g. every tab switch), independent of the
  // useScreenActive-gated effect further down. A short staleTime here would
  // silently refetch on every route change regardless of that 5-minute gate.
  const STALE_MS = 5 * 60_000;

  const query = useInfiniteQuery({
    queryKey: ["incomes-infinite", keyParams],
    initialPageParam: undefined as string | undefined,

    queryFn: ({ pageParam }) =>
      IncomeApi.getIncomesCursor({
        ...keyParams,
        cursor: pageParam,
      }),

    getNextPageParam: (lastPage: any) =>
      lastPage?.hasMore ? lastPage.nextCursor ?? undefined : undefined,

    refetchInterval: false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,

    staleTime: STALE_MS,
    gcTime: 30 * 60_000,
  });

  useEffect(() => {
    if (!isActiveScreen) return;

    // first entry: let initial fetch happen naturally
    if (!query.data) return;

    // only refetch if older than 5 minutes
    const age = Date.now() - (query.dataUpdatedAt ?? 0);
    if (age >= STALE_MS) {
      query.refetch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActiveScreen]);

  // Flatten pages -> items (AND DEDUPE like you did in screen)
  const items = useMemo(() => {
    const pages = query.data?.pages ?? [];
    const all = pages.flatMap((p: any) => p?.data ?? []);

    const map = new Map<string, any>();
    for (const r of all) map.set(String(r._id), r);
    return Array.from(map.values());
  }, [query.data?.pages]);

  const lastPage = query.data?.pages?.[query.data.pages.length - 1];
  const nextCursor = lastPage?.nextCursor ?? null;
  const hasMore = lastPage?.hasMore ?? false;

  return {
    ...query,
    items,
    nextCursor,
    hasMore,

    loadMore: () => {
      if (query.isFetchingNextPage) return;
      if (!hasMore) return;
      query.fetchNextPage();
    },

    refreshTop: async () => {
      queryClient.setQueryData(["incomes-infinite", keyParams], (old: any) => {
        if (!old?.pages?.length) return old;

        return {
          ...old,
          pages: [old.pages[0]],
          pageParams: old.pageParams?.length ? [old.pageParams[0]] : old.pageParams,
        };
      });

      await query.refetch();
    },
  };
}

export function useIncome(incomeId: string | null, enabled: boolean) {
  return useQuery<FullIncome>({
    queryKey: ["income", incomeId],
    enabled: enabled && !!incomeId,
    queryFn: async () => {
      if (!incomeId) throw new Error("Missing incomeId");
      return IncomeApi.getSingleIncome(incomeId);
    },
  });
}

/* -------- MUTATIONS: income and pay saves show at once ("instant saves") -------- */

/**
 * Every income and pay save shares this key: the "Saving …" pill reads it, and a reload after one save
 * waits while another is still on its way (it would come back without that one's change).
 */
export const INCOME_SAVE_KEY = ["income-save"] as const;

const LISTS: QueryKey = ["incomes-infinite"];
const OVERVIEW: QueryKey = ["income-overview"];

/** The phone's own day, YYYY-MM-DD (Australia, like the server's paydays) */
function localDay() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
/** Today as the server's list filter sees it (UTC) */
const utcToday = () => new Date().toISOString().slice(0, 10);

/**
 * After an income or pay save (done or failed): reload the income list, the top of the tab and the
 * dashboard. If another save is still on its way, that one reloads when it's done instead.
 */
function reloadAfterIncomeSave(queryClient: QueryClient, opts: { label: string; startedAt?: number; reloadList?: boolean }) {
  if (queryClient.isMutating({ mutationKey: INCOME_SAVE_KEY }) > 1) return;
  const reload = Promise.all([
    queryClient.invalidateQueries({ queryKey: ["incomes"], exact: false }),
    queryClient.invalidateQueries({
      queryKey: LISTS,
      exact: false,
      // A delete doesn't reload the list: the row folds away, then is dropped from the cache
      refetchType: opts.reloadList === false ? "none" : "active",
    }),
    queryClient.invalidateQueries({ queryKey: OVERVIEW }),
    invalidateDashboard(queryClient),
  ]);
  logSaveTiming(opts.label, opts.startedAt, reload);
}

/** Put a row into every cached list it fits (at its place), or change it where it is */
function putRow(queryClient: QueryClient, row: IncomeRow, insert: boolean) {
  const today = utcToday();
  patchCachedLists<IncomeRow>(queryClient, LISTS, (data, key) => {
    const params = (key[1] ?? {}) as IncomeListParams;
    return (
      patchRow(data, row._id, row, {
        matches: (r) => incomeMatches(r, params, today),
        compare: incomeCompare(params),
        insertIfMissing: insert,
      }) ?? data
    );
  });
}
const dropRow = (queryClient: QueryClient, id: string) =>
  patchCachedLists<IncomeRow>(queryClient, LISTS, (data) => patchRow(data, id, null) ?? data);

/** Change the cached top of the tab (if it's been loaded) */
function patchOverview(queryClient: QueryClient, fn: (ov: IncomeOverview) => IncomeOverview) {
  const ov = queryClient.getQueryData<IncomeOverview>(OVERVIEW);
  if (ov) queryClient.setQueryData<IncomeOverview>(OVERVIEW, fn(ov));
}

/** What the Add sheet saves for one-off money (with the phone's tag) */
export type AddIncomeInput = AddIncomePayload & { clientId: string };

/**
 * Adding one-off money shows straight away: received money goes into every cached list it fits (with a
 * stand-in id), money dated ahead goes under "coming up". The server saves behind it; the phone's tag
 * (clientId) means sending it again never adds it twice. If the save fails, it goes again; the caller says
 * so (a banner with Try again).
 */
export function useAddIncome() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [...INCOME_SAVE_KEY, "add"],
    mutationFn: (payload: AddIncomeInput) => IncomeApi.addIncome(payload),
    onMutate: async (payload) => {
      const startedAt = saveStarted();
      // A reload already on its way would come back without the new row
      await Promise.all([queryClient.cancelQueries({ queryKey: LISTS }), queryClient.cancelQueries({ queryKey: OVERVIEW })]);
      const today = queryClient.getQueryData<IncomeOverview>(OVERVIEW)?.today ?? localDay();
      const row = newIncomeRow(payload, today) as IncomeRow;
      if (row.status === "pending") {
        const ymd = row.date.slice(0, 10);
        patchOverview(queryClient, (ov) =>
          withUpcoming(ov, { _id: row._id, name: row.name, amount: row.amount, date: ymd, payday: null, pay: null, notes: row.notes ?? null, status: "pending", projected: false, clientId: row.clientId })
        );
      } else {
        putRow(queryClient, row, true);
      }
      return { startedAt, tempId: row._id };
    },
    onError: (_err, _payload, ctx) => {
      // Not saved: the new row goes again
      if (!ctx) return;
      dropRow(queryClient, ctx.tempId);
      patchOverview(queryClient, (ov) => withoutUpcoming(ov, ctx.tempId));
    },
    onSettled: (_res, err, _vars, ctx) => {
      reloadAfterIncomeSave(queryClient, { label: "add income", startedAt: err ? undefined : ctx?.startedAt });
    },
  });
}

/** What the edit sheet saves */
export type IncomeEditInput = { id: string; payload: EditIncomePayload; name?: string };

/**
 * Editing an income shows straight away: the row changes in every cached list (moving to its new day, or
 * leaving a filtered list it no longer fits), and the server saves behind it. If the save fails, the row
 * goes back to how it was; the caller says so (a banner with Try again).
 */
export function useUpdateIncome() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [...INCOME_SAVE_KEY, "edit"],
    mutationFn: (input: IncomeEditInput) => IncomeApi.updateIncome(input.id, input.payload),
    onMutate: async ({ id, payload }) => {
      const startedAt = saveStarted();
      // A reload already on its way would bring the old row back over the new one
      await Promise.all([queryClient.cancelQueries({ queryKey: LISTS }), queryClient.cancelQueries({ queryKey: OVERVIEW })]);
      const today = utcToday();
      const before: { key: QueryKey; row: IncomeRow; index: number }[] = [];
      for (const [key, data] of queryClient.getQueriesData<Infinite<IncomeRow>>({ queryKey: LISTS })) {
        const found = findRow(data, id);
        if (!found) continue;
        before.push({ key, ...found });
        const params = (key[1] ?? {}) as IncomeListParams;
        queryClient.setQueryData(
          key,
          patchRow(data, id, editedIncomeRow(found.row, payload), {
            matches: (r) => incomeMatches(r, params, today),
            compare: incomeCompare(params),
          })
        );
      }
      // Money still to come (opened from "coming up"): its name, amount and day change there too
      const overviewBefore = queryClient.getQueryData<IncomeOverview>(OVERVIEW);
      const waiting = overviewBefore?.upcoming.find((u) => u._id === id);
      if (waiting) {
        const amount = payload.amount != null ? Number(payload.amount) : waiting.amount;
        patchOverview(queryClient, (ov) =>
          withUpcoming(withoutUpcoming(ov, id), {
            ...waiting,
            name: payload.name ?? waiting.name,
            amount: Math.round(amount * 100) / 100,
            date: payload.date ? payload.date.slice(0, 10) : waiting.date,
            notes: payload.notes !== undefined ? payload.notes?.trim() || null : waiting.notes,
          })
        );
      }
      return { startedAt, before, waiting };
    },
    onError: (_err, { id }, ctx) => {
      // Back to how it was, in every list it was in
      for (const b of ctx?.before ?? []) {
        const params = (b.key[1] ?? {}) as IncomeListParams;
        queryClient.setQueryData<Infinite<IncomeRow>>(b.key, (data) =>
          patchRow(data, id, b.row, { compare: incomeCompare(params), insertIfMissing: true, at: b.index })
        );
      }
      const waiting = ctx?.waiting;
      if (waiting) patchOverview(queryClient, (ov) => withUpcoming(withoutUpcoming(ov, id), waiting));
    },
    onSettled: (_res, err, vars, ctx) => {
      void queryClient.invalidateQueries({ queryKey: ["income", vars.id], exact: true });
      reloadAfterIncomeSave(queryClient, { label: "edit income", startedAt: err ? undefined : ctx?.startedAt });
    },
  });
}

/** Income saves on their way to the server right now, for the "Saving …" pill and "Still saving" */
export function useIncomeSaving(): { ids: string[]; names: string[] } {
  const pending = useMutationState({
    filters: { mutationKey: INCOME_SAVE_KEY, status: "pending" },
    select: (m) => ({ kind: String(m.options.mutationKey?.[1] ?? ""), vars: m.state.variables as any }),
  });
  // Deleting isn't saving something: its own pill says "Deleting …"
  const saving = pending.filter((m) => m.kind !== "delete" && m.kind !== "pay-delete");
  return {
    ids: saving.map((m) => String(m.vars?.id ?? "")).filter(Boolean),
    names: saving.map((m) => String(m.vars?.name ?? m.vars?.item?.name ?? "")),
  };
}

export function useDeleteIncome() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: [...INCOME_SAVE_KEY, "delete"],
    mutationFn: (id: string) => IncomeApi.deleteIncome(id),
    onMutate: () => ({ startedAt: saveStarted() }),
    onSuccess: (_res, id) => {
      queryClient.removeQueries({ queryKey: ["income", id], exact: true });
    },
    onSettled: (_res, err, _id, ctx) => {
      reloadAfterIncomeSave(queryClient, { label: "delete income", startedAt: err ? undefined : ctx?.startedAt, reloadList: false });
    },
  });
}

/* ---------------- pays and paydays ---------------- */

/** Top of the Income tab: paydays to confirm, what's still to come, and the person's pays */
export function useIncomeOverview() {
  return useQuery({
    queryKey: OVERVIEW,
    queryFn: () => PayApi.overview(),
    staleTime: 30_000,
    // Paydays are made on the server (hourly), so look again whenever the app comes back to the front
    refetchOnWindowFocus: true,
  });
}

/**
 * A pay or payday change that shows straight away: `optimistic` changes the cached top of the tab (and
 * lists) the moment it's sent and returns how to put it back; the server saves behind it. A reload
 * already on its way is stopped first, so it can't bring back what was just answered.
 */
function usePayMutation<V>(
  kind: string,
  fn: (v: V) => Promise<unknown>,
  optimistic: (queryClient: QueryClient, v: V) => (() => void) | void
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [...INCOME_SAVE_KEY, kind],
    mutationFn: fn,
    onMutate: async (v: V) => {
      const startedAt = saveStarted();
      await Promise.all([queryClient.cancelQueries({ queryKey: OVERVIEW }), queryClient.cancelQueries({ queryKey: LISTS })]);
      const undo = optimistic(queryClient, v) || undefined;
      return { startedAt, undo };
    },
    onError: (_err, _v, ctx) => {
      ctx?.undo?.();
      // Nothing else changing pays: what's coming up is as it was (no "Updating…")
      if (queryClient.isMutating({ predicate: (m) => String(m.options.mutationKey?.[1] ?? "").startsWith("pay-") }) <= 1) {
        patchOverview(queryClient, (ov) => (ov.updating ? { ...ov, updating: false } : ov));
      }
    },
    onSettled: (_res, err, _v, ctx) => {
      reloadAfterIncomeSave(queryClient, { label: kind, startedAt: err ? undefined : ctx?.startedAt });
    },
  });
}

/** Put a pay back as it was (an edit, stop or start-again that couldn't be saved) */
const payBack = (queryClient: QueryClient, old: Pay | undefined) => () => {
  if (old) patchOverview(queryClient, (ov) => withPay(ov, old));
};
const cachedPay = (queryClient: QueryClient, id: string) =>
  queryClient.getQueryData<IncomeOverview>(OVERVIEW)?.pays.find((p) => String(p._id) === String(id));
const overviewToday = (queryClient: QueryClient) => queryClient.getQueryData<IncomeOverview>(OVERVIEW)?.today ?? localDay();

/** Set up a pay (from the Add sheet): shows under your pays at once, with a stand-in id */
export type AddPayInput = PayPayload & { clientId: string };
export const useAddPay = () =>
  usePayMutation("pay-add", (p: AddPayInput) => PayApi.addPay(p), (qc, p) => {
    const pay = newPay(p, overviewToday(qc)) as Pay;
    patchOverview(qc, (ov) => withPay(ov, pay, { reschedule: true }));
    return () => patchOverview(qc, (ov) => ({ ...ov, pays: ov.pays.filter((x) => x._id !== pay._id) }));
  });

export type EditPayInput = { id: string; payload: Partial<PayPayload>; name?: string };
export const useEditPay = () =>
  usePayMutation("pay-edit", (v: EditPayInput) => PayApi.editPay(v.id, v.payload), (qc, v) => {
    const old = cachedPay(qc, v.id);
    if (!old) return;
    const { pay, reschedule } = changedPay(old, v.payload as PayChange, overviewToday(qc));
    patchOverview(qc, (ov) => withPay(ov, pay, { reschedule }));
    return () => patchOverview(qc, (ov) => withPay(ov, old));
  });

export type PayIdInput = { id: string; name?: string };
export const useStopPay = () =>
  usePayMutation("pay-stop", (v: PayIdInput) => PayApi.stopPay(v.id), (qc, v) => {
    const old = cachedPay(qc, v.id);
    if (!old) return;
    const before = qc.getQueryData<IncomeOverview>(OVERVIEW)?.upcoming ?? [];
    patchOverview(qc, (ov) => withoutProjected(withPay(ov, stoppedPay(old, ov.today)), v.id));
    return () => {
      payBack(qc, old)();
      // its paydays worked out ahead come back
      const projected = before.filter((u) => u.projected && String(u.pay) === String(v.id));
      patchOverview(qc, (ov) => ({ ...ov, upcoming: [...ov.upcoming, ...projected].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) }));
    };
  });

export type ResumePayInput = { id: string; nextPayday: string; name?: string };
export const useResumePay = () =>
  usePayMutation("pay-resume", (v: ResumePayInput) => PayApi.resumePay(v.id, v.nextPayday), (qc, v) => {
    const old = cachedPay(qc, v.id);
    if (!old) return;
    patchOverview(qc, (ov) => withPay(ov, resumedPay(old, v.nextPayday, ov.today), { reschedule: true }));
    return payBack(qc, old);
  });

/** Delete a pay: it goes at once with its paydays not received; received ones stay as one-off money */
export const useDeletePay = () =>
  usePayMutation("pay-delete", (v: PayIdInput) => PayApi.deletePay(v.id), (qc, v) => {
    let removed: RemovedPay<IncomeOverview> | null = null;
    patchOverview(qc, (ov) => {
      const out = withoutPay(ov, v.id);
      removed = out.removed;
      return out.next;
    });
    // Received paydays from it stay in the list, now as one-off money
    const before: { key: QueryKey; data: Infinite<IncomeRow> }[] = [];
    patchCachedLists<IncomeRow>(qc, LISTS, (data, key) => {
      if (!data.pages.some((p) => p.data.some((r) => String(r.pay) === String(v.id)))) return data;
      before.push({ key, data });
      return { ...data, pages: data.pages.map((p) => ({ ...p, data: p.data.map((r) => (String(r.pay) === String(v.id) ? { ...r, pay: null } : r)) })) };
    });
    return () => {
      const back = removed;
      if (back) patchOverview(qc, (ov) => withPayBack(ov, back));
      for (const b of before) qc.setQueryData(b.key, b.data);
    };
  });

/** "It arrived": the payday leaves "check your pay" and shows in the income list at once */
export type ConfirmInput = { id: string; amount?: number; date?: string; notes?: string | null; item?: WaitingIncome };
export const useConfirmIncome = () =>
  usePayMutation(
    "confirm",
    (v: ConfirmInput) => PayApi.confirm(v.id, { amount: v.amount, date: v.date, notes: v.notes }),
    (qc, v) => {
      let taken: { item: WaitingIncome | null; index: number } = { item: null, index: -1 };
      patchOverview(qc, (ov) => {
        const out = withoutWaiting(ov, v.id);
        taken = out;
        return out.next;
      });
      const item = taken.item ?? v.item ?? null;
      if (item?._id) putRow(qc, receivedIncomeRow({ ...item, _id: item._id }, v) as IncomeRow, true);
      return () => {
        if (taken.item) patchOverview(qc, (ov) => withWaitingBack(ov, taken.item!, taken.index));
        if (item?._id) dropRow(qc, item._id);
      };
    }
  );

/** "Didn't get paid": the payday leaves "check your pay" at once */
export type MissedInput = { id: string; notes?: string | null; item?: WaitingIncome };
export const useMissedIncome = () =>
  usePayMutation(
    "missed",
    (v: MissedInput) => PayApi.missed(v.id, { notes: v.notes }),
    (qc, v) => {
      let taken: { item: WaitingIncome | null; index: number } = { item: null, index: -1 };
      patchOverview(qc, (ov) => {
        const out = withoutWaiting(ov, v.id);
        taken = out;
        return out.next;
      });
      return () => {
        if (taken.item) patchOverview(qc, (ov) => withWaitingBack(ov, taken.item!, taken.index));
      };
    }
  );
