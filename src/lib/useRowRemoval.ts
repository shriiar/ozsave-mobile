// src/lib/useRowRemoval.ts
// Deleting rows from a cursor list (costs, incomes, bills), any number at once:
//   - while the server deletes a row, it's dimmed and locked, and the "Deleting …" pill shows
//   - once deleted, it folds away, then it's dropped from the cached list
//   - if the delete fails, the row unlocks again
// Each row is tracked by its own id, so starting a second delete never cancels or hides the first.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { removeFromInfinite } from "./removeFromInfinite";

function without<T>(set: Set<T>, value: T): Set<T> {
    if (!set.has(value)) return set;
    const next = new Set(set);
    next.delete(value);
    return next;
}

export function useRowRemoval(listKey: string) {
    const queryClient = useQueryClient();
    // Being deleted on the server: id -> name (for the pill)
    const [busy, setBusy] = useState<Map<string, string>>(() => new Map());
    // Deleted, folding away
    const [removing, setRemoving] = useState<Set<string>>(() => new Set());

    const onDeleting = useCallback((id: string, name: string) => {
        setBusy((prev) => new Map(prev).set(id, name));
    }, []);

    const onDeleted = useCallback((id: string) => {
        setBusy((prev) => {
            const next = new Map(prev);
            next.delete(id);
            return next;
        });
        setRemoving((prev) => new Set(prev).add(id));
    }, []);

    const onFailed = useCallback((id: string) => {
        setBusy((prev) => {
            const next = new Map(prev);
            next.delete(id);
            return next;
        });
    }, []);

    /** The row has folded away: drop it from the list */
    const finishRemove = useCallback(
        (id: string) => {
            removeFromInfinite(queryClient, listKey, id);
            setRemoving((prev) => without(prev, id));
        },
        [queryClient, listKey]
    );

    const names = [...busy.values()];
    const pillText =
        names.length === 0 ? null : names.length === 1 ? (names[0] ? `Deleting ${names[0]}…` : "Deleting…") : `Deleting ${names.length} items…`;

    return {
        removingIds: removing,
        isRemoving: (id: string) => removing.has(id),
        isLocked: (id: string) => busy.has(id) || removing.has(id),
        pillText,
        /** Changes whenever a row's state does, for FlatList's extraData */
        stateKey: `${[...busy.keys()].join(",")}|${[...removing].join(",")}`,
        onDeleting,
        onDeleted,
        onFailed,
        finishRemove,
    };
}

/** The server says the item isn't there: it was already deleted (e.g. by an earlier tap). */
export function isAlreadyGone(err: any): boolean {
    const status = err?.response?.status;
    const msg = String(err?.response?.data?.message ?? err?.message ?? "");
    return status === 404 || /^invalid request$/i.test(msg.trim()) || /not found/i.test(msg);
}
