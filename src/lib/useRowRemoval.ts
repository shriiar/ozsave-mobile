// src/lib/useRowRemoval.ts
// Deleting rows from a cursor list (costs, incomes, bills), any number at once:
//   - the moment you confirm, the row folds away (like Mail), and the "Deleting …" pill shows while the
//     server deletes it
//   - once it's both folded and deleted on the server, it's dropped from the cached list
//   - if the delete fails, the row opens back up where it was (and an alert says why)
// Each row is tracked by its own id, so starting a second delete never cancels or hides the first.
import { useQueryClient } from "@tanstack/react-query";
import { tapRemove } from "@/src/lib/haptics";
import { useCallback, useRef, useState } from "react";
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
    // Folding away (or folded): from the moment you confirm
    const [removing, setRemoving] = useState<Set<string>>(() => new Set());
    // Which of those have finished folding, and which the server has deleted (refs: both are read in
    // callbacks that can arrive in either order)
    const folded = useRef<Set<string>>(new Set());
    const confirmed = useRef<Set<string>>(new Set());

    const drop = useCallback(
        (id: string) => {
            folded.current.delete(id);
            confirmed.current.delete(id);
            removeFromInfinite(queryClient, listKey, id);
            setRemoving((prev) => without(prev, id));
        },
        [queryClient, listKey]
    );

    const onDeleting = useCallback((id: string, name: string) => {
        tapRemove();
        setBusy((prev) => new Map(prev).set(id, name));
        setRemoving((prev) => new Set(prev).add(id));
    }, []);

    const onDeleted = useCallback(
        (id: string) => {
            setBusy((prev) => {
                const next = new Map(prev);
                next.delete(id);
                return next;
            });
            if (folded.current.has(id)) drop(id);
            else {
                confirmed.current.add(id);
                setRemoving((prev) => new Set(prev).add(id));
            }
        },
        [drop]
    );

    const onFailed = useCallback((id: string) => {
        setBusy((prev) => {
            const next = new Map(prev);
            next.delete(id);
            return next;
        });
        folded.current.delete(id);
        confirmed.current.delete(id);
        // The row opens back up
        setRemoving((prev) => without(prev, id));
    }, []);

    /** The row has folded away: drop it from the list once the server has deleted it too */
    const finishRemove = useCallback(
        (id: string) => {
            if (confirmed.current.has(id)) drop(id);
            else folded.current.add(id);
        },
        [drop]
    );

    // Not shown any more (deleting happens without a pop-up; only a failed delete says anything), kept for callers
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
