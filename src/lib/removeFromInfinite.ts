// src/lib/removeFromInfinite.ts
// Drops one item from every cached page of a cursor list (costs, incomes, bills), so a delete shows at
// once without reloading the whole list. The list is also marked out of date, so it quietly refreshes
// next time it's opened or pulled.
import type { QueryClient } from "@tanstack/react-query";

type Page = { data: { _id: string }[] } & Record<string, unknown>;
type Infinite = { pages: Page[]; pageParams: unknown[] };

export function removeFromInfinite(queryClient: QueryClient, listKey: string, id: string) {
    queryClient.setQueriesData<Infinite>({ queryKey: [listKey] }, (old) =>
        old?.pages
            ? { ...old, pages: old.pages.map((p) => ({ ...p, data: (p.data ?? []).filter((x) => String(x._id) !== String(id)) })) }
            : old,
    );
    queryClient.invalidateQueries({ queryKey: [listKey], exact: false, refetchType: "none" });
}

/** The rows either side of rows[index] for grouping, skipping a row that is folding away, so the rows
 * around it take over its day heading and rounded corners while it goes. */
export function neighbours<T extends { _id: string }>(rows: T[], index: number, removingId: string | null): [T | undefined, T | undefined] {
    if (rows[index]?._id === removingId) return [rows[index - 1], rows[index + 1]];
    let p = index - 1;
    if (rows[p]?._id === removingId) p--;
    let n = index + 1;
    if (rows[n]?._id === removingId) n++;
    return [rows[p], rows[n]];
}
