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

/** The rows either side of rows[index] for grouping, skipping rows that are folding away, so the rows
 * around them take over their day heading and rounded corners while they go. */
export function neighbours<T extends { _id: string }>(rows: T[], index: number, removing: Set<string> | string | null): [T | undefined, T | undefined] {
    const gone = (row: T | undefined) =>
        !!row && (removing instanceof Set ? removing.has(row._id) : row._id === removing);
    if (gone(rows[index])) return [rows[index - 1], rows[index + 1]];
    let p = index - 1;
    while (gone(rows[p])) p--;
    let n = index + 1;
    while (gone(rows[n])) n++;
    return [rows[p], rows[n]];
}
