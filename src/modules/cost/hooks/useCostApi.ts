// src/modules/cost/hooks/useCostApi.ts
import { useEffect, useMemo } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";

import {
  CostApi,
  GetCostsCursorParams,
  CostsCursorResponse,
  AddCostPayload,
  CostItemPayload,
} from "../api";

import { invalidateDashboard } from "../../dashboard/hooks/hook";
import { useScreenActive } from "../../../hooks/useScreenActive";
import { saveStarted, logSaveTiming } from "../../../lib/saveTiming";

/**
 * ✅ MOBILE ONLY
 * Cursor pagination (infinite scroll)
 *
 * Backend:
 *  GET /cost/costs?limit=10&cursor=<lastId>
 *
 * Response:
 *  { data: CostRow[], nextCursor: string|null, hasMore: boolean }
 */
export function useInfiniteCosts(params: Omit<GetCostsCursorParams, "cursor">) {
  const queryClient = useQueryClient();
  const { isActiveScreen } = useScreenActive();

  // Keep queryKey stable (avoid new object identity surprises)
  const keyParams = useMemo(
    () => ({
      limit: params.limit ?? 10,
      paidBy: params.paidBy,
      isOnlyUserCost: params.isOnlyUserCost,
      category: params.category,
      from: params.from,
      to: params.to,

      // NOTE: cursor mode should ignore sortBy/sortOrder on backend,
      // but we keep them here in case you still pass them.
      sortBy: params.sortBy,
      sortOrder: params.sortOrder,
    }),
    [
      params.limit,
      params.paidBy,
      params.isOnlyUserCost,
      params.category,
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
    queryKey: ["costs-infinite", keyParams],
    initialPageParam: undefined as string | undefined,

    queryFn: ({ pageParam }) =>
      CostApi.getCostsCursor({
        ...keyParams,
        cursor: pageParam, // ✅ IMPORTANT: this is how cursor gets passed
      }),

    getNextPageParam: (lastPage: CostsCursorResponse) =>
      lastPage?.hasMore ? lastPage.nextCursor ?? undefined : undefined,

    // no polling by default for costs
    refetchInterval: false,
    refetchIntervalInBackground: false,

    // don’t auto-refetch on random focus events (we control it via useScreenActive)
    refetchOnWindowFocus: false,

    staleTime: STALE_MS,
    gcTime: 30 * 60_000,
  });

  /**
   * ✅ “Real app” behavior:
   * When the screen becomes active again (focused + foreground),
   * refresh the first page (cleanly).
   *
   * In v5: NO query.remove(). Use queryClient.removeQueries().
   */

  useEffect(() => {
    if (!isActiveScreen) return;

    // ✅ First time screen opens: let the normal initial fetch happen
    if (!query.data) return;

    // ✅ Only refetch if cache is older than 5 minutes
    const age = Date.now() - (query.dataUpdatedAt ?? 0);
    if (age >= STALE_MS) {
      query.refetch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActiveScreen]);

  // Flatten pages -> items
  const items = useMemo(() => {
    const pages = query.data?.pages ?? [];
    return pages.flatMap((p) => p?.data ?? []);
  }, [query.data?.pages]);

  const lastPage = query.data?.pages?.[query.data.pages.length - 1];
  const nextCursor = lastPage?.nextCursor ?? null;
  const hasMore = lastPage?.hasMore ?? false;

  return {
    // react-query
    ...query,

    // convenience
    items,
    nextCursor,
    hasMore,

    // infinite scroll helpers
    loadMore: () => {
      if (query.isFetchingNextPage) return;
      if (!hasMore) return;
      query.fetchNextPage();
    },

    // pull-to-refresh style helper
    // pull-to-refresh style helper
    refreshTop: async () => {
      queryClient.setQueryData(["costs-infinite", keyParams], (old: any) => {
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

/* ---------------- MUTATIONS ----------------
 * Keep names same.
 * If your mobile repo does NOT have add/edit/delete endpoints wired yet,
 * comment these out to avoid TS errors.
 */

export function useAddCost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: AddCostPayload) => CostApi.addCost(payload),
    onMutate: saveStarted,
    // The sheet closes as soon as the server has saved; the list and dashboard reload behind it
    onSuccess: (_res, _vars, startedAt) => {
      const reload = Promise.all([
        queryClient.invalidateQueries({ queryKey: ["costs-infinite"], exact: false }),
        invalidateDashboard(queryClient),
      ]);
      logSaveTiming("add cost", startedAt, reload);
    },
  });
}

export function useUpdateCost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; payload: Partial<Omit<CostItemPayload, "files">> & { notes?: string } }) =>
      CostApi.updateCost(input.id, input.payload),
    onMutate: saveStarted,
    // The sheet closes as soon as the server has saved; the list and dashboard reload behind it
    onSuccess: (_res, _vars, startedAt) => {
      const reload = Promise.all([
        queryClient.invalidateQueries({ queryKey: ["costs-infinite"], exact: false }),
        invalidateDashboard(queryClient),
      ]);
      logSaveTiming("edit cost", startedAt, reload);
    },
  });
}

export function useDeleteCost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => CostApi.deleteCost(id),
    onMutate: saveStarted,
    onSuccess: (_res, _id, startedAt) => {
      const reload = Promise.all([
        // No reload here: the list folds the row away, then drops it from the cache itself
        queryClient.invalidateQueries({ queryKey: ["costs-infinite"], exact: false, refetchType: "none" }),
        invalidateDashboard(queryClient),
      ]);
      logSaveTiming("delete cost", startedAt, reload);
    },
  });
}