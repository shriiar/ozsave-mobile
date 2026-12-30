import { useEffect, useMemo } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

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
  type PayPayload,
} from "../api";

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

/* -------- MUTATIONS (update invalidations) -------- */

export function useAddIncome() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: AddIncomePayload) => IncomeApi.addIncome(payload),
    onSuccess: () => {
      // The sheet closes as soon as the server has saved; lists and dashboard reload behind it
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ["incomes"], exact: false }),
        queryClient.invalidateQueries({ queryKey: ["incomes-infinite"], exact: false }),
        queryClient.invalidateQueries({ queryKey: ["income-overview"] }),
        invalidateDashboard(queryClient),
      ]);
    },
  });
}

export function useUpdateIncome() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: { id: string; payload: EditIncomePayload }) =>
      IncomeApi.updateIncome(input.id, input.payload),
    onSuccess: (_res, vars) => {
      // The sheet closes as soon as the server has saved; lists and dashboard reload behind it
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ["incomes"], exact: false }),
        queryClient.invalidateQueries({ queryKey: ["incomes-infinite"], exact: false }),
        queryClient.invalidateQueries({ queryKey: ["income", vars.id], exact: true }),
        queryClient.invalidateQueries({ queryKey: ["income-overview"] }),
        invalidateDashboard(queryClient),
      ]);
    },
  });
}

export function useDeleteIncome() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => IncomeApi.deleteIncome(id),
    onSuccess: (_res, id) => {
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ["incomes"], exact: false }),
        // No reload here: the list folds the row away, then drops it from the cache itself
        queryClient.invalidateQueries({ queryKey: ["incomes-infinite"], exact: false, refetchType: "none" }),
        queryClient.invalidateQueries({ queryKey: ["income-overview"] }),
        invalidateDashboard(queryClient),
        queryClient.removeQueries({ queryKey: ["income", id], exact: true }),
      ]);
    },
  });
}

/* ---------------- pays and paydays ---------------- */

/** Top of the Income tab: paydays to confirm, what's still to come, and the person's pays */
export function useIncomeOverview() {
  return useQuery({
    queryKey: ["income-overview"],
    queryFn: () => PayApi.overview(),
    staleTime: 30_000,
    // Paydays are made on the server (hourly), so look again whenever the app comes back to the front
    refetchOnWindowFocus: true,
  });
}

/** Anything that changes pays or paydays refreshes the Income tab and the dashboard */
function usePayMutation<V>(fn: (v: V) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      // The income list and dashboard reload behind the sheet. The pays and paydays (one quick load)
      // are still waited for, so a payday you've just confirmed doesn't flash back after the sheet closes.
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ["incomes-infinite"], exact: false }),
        invalidateDashboard(queryClient),
      ]);
      await queryClient.invalidateQueries({ queryKey: ["income-overview"] });
    },
  });
}

export const useAddPay = () => usePayMutation((p: PayPayload) => PayApi.addPay(p));
export const useEditPay = () => usePayMutation((v: { id: string; payload: Partial<PayPayload> }) => PayApi.editPay(v.id, v.payload));
export const useStopPay = () => usePayMutation((id: string) => PayApi.stopPay(id));
export const useResumePay = () => usePayMutation((v: { id: string; nextPayday: string }) => PayApi.resumePay(v.id, v.nextPayday));
export const useDeletePay = () => usePayMutation((id: string) => PayApi.deletePay(id));
export const useConfirmIncome = () =>
  usePayMutation((v: { id: string; amount?: number; date?: string; notes?: string | null }) =>
    PayApi.confirm(v.id, { amount: v.amount, date: v.date, notes: v.notes })
  );
export const useMissedIncome = () => usePayMutation((v: { id: string; notes?: string | null }) => PayApi.missed(v.id, { notes: v.notes }));
