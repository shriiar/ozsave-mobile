import { useEffect, useMemo } from "react";
import {
  QueryClient,
  useInfiniteQuery,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import {
  BillingApi,
  GetBillingsCursorParams,
  BillingsCursorResponse,
  AddBillingPayload,
  EditBillingPayload,
  FullBilling,
  BillingRow,
  BILL_MUTATION_KEY,
} from "../api";
import { newBillRow, editedBillRow, billMatches, billCompare, type BillListParams } from "../optimistic";
import { patchRow, findRow, type Infinite } from "../../../lib/patchInfinite";
import { patchCachedLists } from "../../../lib/optimisticSave";
import { useAuth } from "../../../context/AuthContext";

import { invalidateDashboard } from "../../dashboard/hooks/hook";
import { useScreenActive } from "../../../hooks/useScreenActive";

/**
 * ✅ MOBILE ONLY
 * Cursor pagination (infinite scroll)
 *
 * Backend:
 *  GET /billing/billings?limit=10&cursor=...
 *
 * Response:
 *  { data: BillingRow[], nextCursor: string|null, hasMore: boolean }
 */
export function useInfiniteBillings(
  params: Omit<GetBillingsCursorParams, "cursor">
) {
  const queryClient = useQueryClient();
  const { isActiveScreen } = useScreenActive();

  // Keep queryKey stable
  const keyParams = useMemo(
    () => ({
      limit: params.limit ?? 10,
      paidBy: params.paidBy,
      isOnlyUserBilling: params.isOnlyUserBilling,
      from: params.from,
      to: params.to,
      sortBy: params.sortBy,
      sortOrder: params.sortOrder,
    }),
    [
      params.limit,
      params.paidBy,
      params.isOnlyUserBilling,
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
    queryKey: ["billings-infinite", keyParams],
    initialPageParam: undefined as string | undefined,

    queryFn: ({ pageParam }) =>
      BillingApi.getBillingsCursor({
        ...keyParams,
        cursor: pageParam,
      }),

    getNextPageParam: (lastPage: BillingsCursorResponse) =>
      lastPage?.hasMore ? lastPage.nextCursor ?? undefined : undefined,

    refetchInterval: false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,

    staleTime: STALE_MS,
    gcTime: 30 * 60_000,
  });

  /**
   * Refresh when screen becomes active again,
   * but only if cache is old enough.
   */
  useEffect(() => {
    if (!isActiveScreen) return;

    // first open: let normal initial fetch happen
    if (!query.data) return;

    const age = Date.now() - (query.dataUpdatedAt ?? 0);
    if (age >= STALE_MS) {
      query.refetch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActiveScreen]);

  // Flatten pages
  const items = useMemo(() => {
    const pages = query.data?.pages ?? [];
    return pages.flatMap((p) => p?.data ?? []);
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
      queryClient.setQueryData(["billings-infinite", keyParams], (old: any) => {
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

export function useBilling(billingId: string | null, open?: boolean) {
  return useQuery<FullBilling>({
    queryKey: ["billing", billingId],
    enabled: !!billingId && (open ?? true),
    queryFn: async () => {
      if (!billingId) throw new Error("Missing billingId");
      return BillingApi.getSingleBilling(billingId);
    },
    staleTime: 0,
  });
}

/** What the Edit bill sheet saves: the bill, the change, and its name for the "Saving …" pill */
export type BillEditInput = { id: string; payload: EditBillingPayload; name?: string };

/**
 * After a bill save (worked or not): reload the bill lists and the dashboard, so the server's figures
 * replace the phone's. Skipped while other bill saves are still on their way: the last one reloads, so a
 * reload can't bring back a list without changes still being saved.
 */
function reloadAfterBillSave(queryClient: QueryClient, billId?: string) {
  if (queryClient.isMutating({ mutationKey: BILL_MUTATION_KEY }) > 1) return;
  void Promise.all([
    queryClient.invalidateQueries({ queryKey: ["billings-infinite"], exact: false }),
    billId ? queryClient.invalidateQueries({ queryKey: ["billing", billId] }) : null,
    invalidateDashboard(queryClient),
  ]);
}

const todayUtcYmd = () => new Date().toISOString().slice(0, 10);
const paramsOf = (key: readonly unknown[]) => (key[1] ?? {}) as BillListParams;

/**
 * Adding a bill shows straight away: it's put in every cached list it fits (at its place in the order)
 * with a stand-in id the moment Save is tapped, and the server saves behind it. It carries the phone's tag
 * (clientId), so sending it again never saves it twice, and the real row (same tag) takes the stand-in's
 * place when the list reloads. If the save fails, the stand-in goes again; the caller says so.
 */
export function useAddBilling() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const me = String((user as any)?._id ?? "");

  return useMutation({
    mutationKey: [...BILL_MUTATION_KEY, "add"],
    mutationFn: (payload: AddBillingPayload) => BillingApi.addBilling(payload),
    onMutate: async (payload) => {
      // A reload already on its way would come back without the new bill
      await queryClient.cancelQueries({ queryKey: ["billings-infinite"] });
      const row = newBillRow(payload as any, me) as BillingRow;
      const today = todayUtcYmd();
      patchCachedLists<BillingRow>(queryClient, ["billings-infinite"], (data, key) => {
        const params = paramsOf(key);
        return patchRow(data, row._id, row, {
          matches: (r) => billMatches(r as any, params, today),
          compare: billCompare(params) as any,
          insertIfMissing: true,
        }) ?? data;
      });
      return { tempId: row._id };
    },
    onError: (_err, _payload, ctx) => {
      // Not saved: the stand-in goes again
      if (!ctx?.tempId) return;
      patchCachedLists<BillingRow>(queryClient, ["billings-infinite"], (data) => patchRow(data, ctx.tempId, null) ?? data);
    },
    onSettled: () => reloadAfterBillSave(queryClient),
  });
}

/**
 * Editing a bill shows straight away: the row changes in every cached list (and moves if its next charge
 * moved) the moment Save is tapped. If the save fails, each list gets the row back as it was.
 */
export function useUpdateBilling() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: [...BILL_MUTATION_KEY, "edit"],
    mutationFn: (input: BillEditInput) => BillingApi.updateBilling(input.id, input.payload),
    onMutate: async ({ id, payload }) => {
      await queryClient.cancelQueries({ queryKey: ["billings-infinite"] });
      const before: { key: readonly unknown[]; row: BillingRow; index: number }[] = [];
      const today = todayUtcYmd();
      patchCachedLists<BillingRow>(queryClient, ["billings-infinite"], (data, key) => {
        const found = findRow(data, id);
        if (!found) return data;
        before.push({ key, row: found.row, index: found.index });
        const params = paramsOf(key);
        return patchRow(data, id, editedBillRow(found.row as any, payload as any) as any, {
          matches: (r) => billMatches(r as any, params, today),
          compare: billCompare(params) as any,
        }) ?? data;
      });
      return { before };
    },
    onError: (_err, _vars, ctx) => {
      // Not saved: put each list's row back where it was
      for (const { key, row, index } of ctx?.before ?? []) {
        const data = queryClient.getQueryData<Infinite<BillingRow>>(key);
        if (!data) continue;
        const next = patchRow(data, row._id, row, { insertIfMissing: true, at: index });
        if (next && next !== data) queryClient.setQueryData(key, next);
      }
    },
    onSettled: (_res, _err, vars) => reloadAfterBillSave(queryClient, vars.id),
  });
}

/** Bills saving on the server right now, for the "Saving …" pill: edits (by id) and the names of new ones */
export function useBillsSaving(): { editing: BillEditInput[]; adding: string[] } {
  const editing = useMutationState({
    filters: { mutationKey: [...BILL_MUTATION_KEY, "edit"], status: "pending" },
    select: (m) => m.state.variables as BillEditInput,
  });
  const adding = useMutationState({
    filters: { mutationKey: [...BILL_MUTATION_KEY, "add"], status: "pending" },
    select: (m) => String((m.state.variables as AddBillingPayload | undefined)?.name ?? ""),
  });
  return { editing, adding };
}

export function useDeleteBilling() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => BillingApi.deleteBilling(id),
    onSuccess: () => {
      // The sheet closes as soon as the server has saved; lists and dashboard reload behind it
      void Promise.all([
        // No reload here: the list folds the row away, then drops it from the cache itself
        queryClient.invalidateQueries({
          queryKey: ["billings-infinite"],
          exact: false,
          refetchType: "none",
        }),
        invalidateDashboard(queryClient),
      ]);
    },
  });
}