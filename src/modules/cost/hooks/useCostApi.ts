// src/modules/cost/hooks/useCostApi.ts
import { useEffect, useMemo } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useMutationState,
  useQueryClient,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";

import {
  CostApi,
  GetCostsCursorParams,
  CostsCursorResponse,
  AddCostPayload,
  CostItemPayload,
  CostRow,
  COST_MUTATION_KEY,
} from "../api";
import { editedCostRow, newCostRow, costMatches, costCompare, type CostEditPayload, type CostListParams } from "../optimistic";
import { patchRow, findRow, type Infinite } from "../../../lib/patchInfinite";
import { useAuth } from "../../../context/AuthContext";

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

/* ---------------- MUTATIONS ---------------- */

type CostEditInput = {
  id: string;
  payload: Partial<Omit<CostItemPayload, "files">> & { notes?: string };
  /** For the "Saving …" pill */
  name?: string;
};

/**
 * After a cost save (done or failed): reload the cost list and the dashboard from the server. If another
 * cost save is still on its way, that one reloads when it's done instead, so a reload never brings back
 * a list without the other change in it.
 */
function reloadAfterCostSave(
  queryClient: QueryClient,
  opts: { label: string; startedAt?: number; reloadList: boolean }
) {
  if (queryClient.isMutating({ mutationKey: COST_MUTATION_KEY }) > 1) return;
  const reload = Promise.all([
    queryClient.invalidateQueries({
      queryKey: ["costs-infinite"],
      exact: false,
      // A delete doesn't reload the list: the row folds away, then is dropped from the cache
      refetchType: opts.reloadList ? "active" : "none",
    }),
    invalidateDashboard(queryClient),
  ]);
  logSaveTiming(opts.label, opts.startedAt, reload);
}

/**
 * Adding costs shows straight away: each new cost is put in every cached list it fits (at its place in the
 * order) the moment Save is tapped, with a stand-in id, and the server saves behind it. Each cost carries
 * the phone's tag (clientId), so sending it again never saves it twice, and when the list reloads the real
 * row (same tag) takes the stand-in's place without a jump. If the save fails, the new rows go again; the
 * caller says so (a banner with Try again).
 */
export function useAddCost() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const me = String((user as any)?._id ?? "");
  return useMutation({
    mutationKey: [...COST_MUTATION_KEY, "add"],
    mutationFn: (payload: AddCostPayload) => CostApi.addCost(payload),
    onMutate: async (payload) => {
      const startedAt = saveStarted();
      // A reload already on its way would come back without the new rows
      await queryClient.cancelQueries({ queryKey: ["costs-infinite"] });
      const today = new Date().toISOString().slice(0, 10);
      const rows = payload.costs.map((c) => newCostRow(c, me) as CostRow);
      for (const [key, data] of queryClient.getQueriesData<Infinite<CostRow>>({ queryKey: ["costs-infinite"] })) {
        const params = (key[1] ?? {}) as CostListParams;
        let next = data;
        for (const row of rows) {
          next = patchRow(next, row._id, row, {
            matches: (r) => costMatches(r, params, me, today),
            compare: costCompare(params),
            insertIfMissing: true,
          });
        }
        if (next !== data) queryClient.setQueryData(key, next);
      }
      return { startedAt, tempIds: rows.map((r) => r._id) };
    },
    onError: (_err, _payload, ctx) => {
      // Not saved: the new rows go again
      for (const [key, data] of queryClient.getQueriesData<Infinite<CostRow>>({ queryKey: ["costs-infinite"] })) {
        let next = data;
        for (const id of ctx?.tempIds ?? []) next = patchRow(next, id, null);
        if (next !== data) queryClient.setQueryData(key, next);
      }
    },
    onSettled: (_res, err, _vars, ctx) => {
      reloadAfterCostSave(queryClient, { label: "add cost", startedAt: err ? undefined : ctx?.startedAt, reloadList: true });
    },
  });
}

/**
 * Editing a cost shows straight away: the row changes in every cached list the moment Save is tapped
 * (moving to its new day, or leaving a filtered list it no longer fits), and the server saves behind it.
 * If the save fails, the row goes back to how it was; the caller says so (a banner with Try again).
 */
export function useUpdateCost() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const me = String((user as any)?._id ?? "");
  return useMutation({
    mutationKey: [...COST_MUTATION_KEY, "edit"],
    mutationFn: (input: CostEditInput) => CostApi.updateCost(input.id, input.payload),
    onMutate: async ({ id, payload }) => {
      const startedAt = saveStarted();
      // A reload already on its way would bring the old row back over the new one
      await queryClient.cancelQueries({ queryKey: ["costs-infinite"] });
      const today = new Date().toISOString().slice(0, 10);
      const before: { key: QueryKey; row: CostRow; index: number }[] = [];
      for (const [key, data] of queryClient.getQueriesData<Infinite<CostRow>>({ queryKey: ["costs-infinite"] })) {
        const found = findRow(data, id);
        if (!found) continue;
        before.push({ key, ...found });
        const params = (key[1] ?? {}) as CostListParams;
        queryClient.setQueryData(
          key,
          patchRow(data, id, editedCostRow(found.row, payload as CostEditPayload, me), {
            matches: (r) => costMatches(r, params, me, today),
            compare: costCompare(params),
          })
        );
      }
      return { startedAt, before };
    },
    onError: (_err, { id }, ctx) => {
      // Back to how it was, in every list it was in
      for (const b of ctx?.before ?? []) {
        const params = (b.key[1] ?? {}) as CostListParams;
        queryClient.setQueryData<Infinite<CostRow>>(b.key, (data) =>
          patchRow(data, id, b.row, { compare: costCompare(params), insertIfMissing: true, at: b.index })
        );
      }
    },
    onSettled: (_res, err, _vars, ctx) => {
      reloadAfterCostSave(queryClient, { label: "edit cost", startedAt: err ? undefined : ctx?.startedAt, reloadList: true });
    },
  });
}

/** Costs saving on the server right now, for the "Saving …" pill: edits (by id) and the names of new ones */
export function useCostsSaving(): { editing: CostEditInput[]; adding: string[] } {
  const editing = useMutationState({
    filters: { mutationKey: [...COST_MUTATION_KEY, "edit"], status: "pending" },
    select: (m) => m.state.variables as CostEditInput,
  });
  const adding = useMutationState({
    filters: { mutationKey: [...COST_MUTATION_KEY, "add"], status: "pending" },
    select: (m) => ((m.state.variables as AddCostPayload | undefined)?.costs ?? []).map((c) => c.name),
  }).flat();
  return { editing, adding };
}

export function useDeleteCost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [...COST_MUTATION_KEY, "delete"],
    mutationFn: (id: string) => CostApi.deleteCost(id),
    onMutate: () => ({ startedAt: saveStarted() }),
    onSettled: (_res, err, _id, ctx) => {
      reloadAfterCostSave(queryClient, { label: "delete cost", startedAt: err ? undefined : ctx?.startedAt, reloadList: false });
    },
  });
}
