// Shared pieces for saves that show at once ("instant saves"): the phone changes its cached lists the
// moment Save is tapped, the server saves behind, and a failure puts things back with a Try again banner.
// Costs started this; bills, income, pays and goals use the same pieces. No React here, so it can be tested.
import type { QueryClient, QueryKey } from "@tanstack/react-query";
import type { Infinite } from "./patchInfinite";

/** Long enough for a sheet to slide away, or it would cover the banner that follows */
export const SHEET_GONE_MS = 450;

/** The id a new row has until the server has saved it */
export const TEMP_ID_PREFIX = "temp-";
export const isTempId = (id: unknown) => String(id ?? "").startsWith(TEMP_ID_PREFIX);

/** A made-up tag for something new (letters, digits, - and _ only, as the server wants) */
export function newClientId(): string {
    return `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Change every cached copy of a list (every filter and sort the person has looked at) in one go.
 * `fn` gets each list and its query key and returns the new list (or the same one for no change).
 */
export function patchCachedLists<T>(
    queryClient: QueryClient,
    prefix: QueryKey,
    fn: (data: Infinite<T>, key: QueryKey) => Infinite<T>,
): void {
    for (const [key, data] of queryClient.getQueriesData<Infinite<T>>({ queryKey: prefix })) {
        if (!data?.pages) continue;
        const next = fn(data, key);
        if (next !== data) queryClient.setQueryData(key, next);
    }
}

/** Are all these tags (clientId) in some cached copy of the list? Used after a save that got no answer. */
export function tagsInCachedLists(queryClient: QueryClient, prefix: QueryKey, tags: string[]): boolean {
    if (!tags.length) return false;
    const seen = new Set<string>();
    for (const [, data] of queryClient.getQueriesData<Infinite<{ clientId?: string | null }>>({ queryKey: prefix })) {
        for (const page of data?.pages ?? []) for (const r of page.data ?? []) if (r?.clientId) seen.add(r.clientId);
    }
    return tags.every((t) => seen.has(t));
}

/** The error had no answer from the server (no internet, timed out): it may have saved anyway */
export const noAnswer = (error: unknown) => !(error as any)?.response;

/** Wait until a sheet has slid away (it closed at `closedAt`), then run `fn` */
export function afterSheetGone(closedAt: number, fn: () => void) {
    setTimeout(fn, Math.max(0, SHEET_GONE_MS - (Date.now() - closedAt)));
}
