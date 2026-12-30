// src/lib/patchInfinite.ts
// Changes one row in a cached cursor list (costs, and later incomes and bills) without reloading it, so an
// edit shows the moment you tap Save. Used together with removeFromInfinite.ts. The list is reloaded from
// the server once the save is done, so anything worked out here is only for that second or so.
//
// Plain functions with no React Query in them, so they can be tested on their own (tests/optimistic).

export type Page<T> = { data: T[] } & Record<string, unknown>;
export type Infinite<T> = { pages: Page<T>[]; pageParams: unknown[] };

type Options<T> = {
    /** Does the row still belong in this list (its filters)? If not, it's taken out. */
    matches?: (row: T) => boolean;
    /** The list's order. When given, the changed row moves to where it now belongs among the loaded rows. */
    compare?: (a: T, b: T) => number;
    /** The row isn't in this list (yet): add it, at its place in the order, or at `at` with no order. */
    insertIfMissing?: boolean;
    /** Where to add a missing row when there's no order (e.g. where it was before), counted across pages. */
    at?: number;
};

/**
 * The list with the row `id` replaced by `next`, or taken out when `next` is null or no longer matches.
 * Pages keep their sizes (the last one shrinks or grows by the row), so scrolling and "load more" carry on.
 * Returns the same object when nothing changed.
 */
export function patchRow<T extends { _id: string }>(
    data: Infinite<T> | undefined,
    id: string,
    next: T | null,
    opts: Options<T> = {}
): Infinite<T> | undefined {
    if (!data?.pages) return data;
    const sizes = data.pages.map((p) => (p.data ?? []).length);
    const rows = data.pages.flatMap((p) => p.data ?? []);
    const index = rows.findIndex((r) => String(r._id) === String(id));
    const keep = !!next && (!opts.matches || opts.matches(next));

    if (index < 0 && !(keep && opts.insertIfMissing)) return data;

    let out = rows.slice();
    if (index >= 0) out.splice(index, 1);
    if (keep && next) {
        if (opts.compare) {
            // After the last loaded row that comes before it (stable, so equal rows keep their order)
            let i = 0;
            while (i < out.length && opts.compare(out[i], next) <= 0) i++;
            out.splice(i, 0, next);
        } else {
            const at = index >= 0 ? index : Math.max(0, Math.min(opts.at ?? 0, out.length));
            out.splice(at, 0, next);
        }
    }

    // Same page sizes as before; the change in count lands on the last page
    const diff = out.length - rows.length;
    if (sizes.length) sizes[sizes.length - 1] = Math.max(0, sizes[sizes.length - 1] + diff);
    let start = 0;
    const pages = data.pages.map((p, i) => {
        const size = i === sizes.length - 1 ? out.length - start : sizes[i];
        const slice = out.slice(start, start + size);
        start += size;
        return { ...p, data: slice };
    });
    return { ...data, pages };
}

/** The row with this id in a cached list, and where it is (counted across pages), or null. */
export function findRow<T extends { _id: string }>(data: Infinite<T> | undefined, id: string): { row: T; index: number } | null {
    const rows = data?.pages?.flatMap((p) => p.data ?? []) ?? [];
    const index = rows.findIndex((r) => String(r._id) === String(id));
    return index < 0 ? null : { row: rows[index], index };
}
