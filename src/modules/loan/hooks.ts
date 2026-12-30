// src/modules/loan/hooks.ts
// The loans list and the actions on a loan. Loans never touch balances, costs or goals, so an action
// only re-reads the loans list.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LoanApi, type AddLoanPayload, type EditLoanPayload, type Loans, type PaybackPayload } from "./api";

export const loanKeys = { list: ["loans"] as const };

/** While the Dashboard is on screen, loans are re-read this often (the other person may have just acted) */
const WATCH_EVERY_MS = 60 * 1000;

/**
 * Your loans in this house. A server that doesn't have loans yet answers "not found": then this is
 * `null` and the app shows no Loans part at all (not an error).
 * `watching` (the Dashboard is on screen and the app is open): re-read every minute, and as soon as it
 * comes back on screen. A push about a loan re-reads it at once too.
 */
export function useLoans(enabled = true, watching = false) {
    return useQuery<Loans | null>({
        queryKey: loanKeys.list,
        queryFn: () =>
            LoanApi.list().catch((e: any) => {
                if (e?.response?.status === 404) return null;
                throw e;
            }),
        enabled,
        staleTime: 15 * 1000,
        placeholderData: (prev) => prev,
        // not every minute on a server without loans (it answered "not found")
        refetchInterval: (query) => (watching && query.state.data !== null ? WATCH_EVERY_MS : false),
    });
}

type Action =
    | { kind: "add"; payload: AddLoanPayload }
    | { kind: "edit"; id: string; payload: EditLoanPayload }
    | { kind: "cancel"; id: string }
    | { kind: "received"; id: string; payload: PaybackPayload }
    | { kind: "acceptPayback"; id: string; paybackId: string }
    | { kind: "rejectPayback"; id: string; paybackId: string }
    | { kind: "removePayback"; id: string; paybackId: string }
    | { kind: "forgive"; id: string }
    | { kind: "confirm"; id: string }
    | { kind: "decline"; id: string }
    | { kind: "askPayback"; id: string; payload: PaybackPayload }
    | { kind: "cancelPayback"; id: string; paybackId: string };

function run(a: Action): Promise<unknown> {
    switch (a.kind) {
        case "add":
            return LoanApi.add(a.payload);
        case "edit":
            return LoanApi.edit(a.id, a.payload);
        case "cancel":
            return LoanApi.cancel(a.id);
        case "received":
            return LoanApi.received(a.id, a.payload);
        case "acceptPayback":
            return LoanApi.acceptPayback(a.id, a.paybackId);
        case "rejectPayback":
            return LoanApi.rejectPayback(a.id, a.paybackId);
        case "removePayback":
            return LoanApi.removePayback(a.id, a.paybackId);
        case "forgive":
            return LoanApi.forgive(a.id);
        case "confirm":
            return LoanApi.confirm(a.id);
        case "decline":
            return LoanApi.decline(a.id);
        case "askPayback":
            return LoanApi.askPayback(a.id, a.payload);
        case "cancelPayback":
            return LoanApi.cancelPayback(a.id, a.paybackId);
    }
}

/** Every loan action; the list is re-read after it, whether it worked or not (someone else may have changed it). */
export function useLoanAction() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: run,
        onSettled: () => queryClient.invalidateQueries({ queryKey: loanKeys.list }),
    });
}
