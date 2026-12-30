// src/modules/loan/hooks.ts
// The loans list and the actions on a loan. Loans never touch balances, costs or goals, so an action
// only re-reads the loans list.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { saveErrorText } from "../../lib/saveFailed";
import { LoanApi, type AddLoanPayload, type EditLoanPayload, type EditPaymentPayload, type Loans, type PaymentPayload } from "./api";

export const loanKeys = { list: ["loans"] as const };

/** While the Dashboard is on screen, loans are re-read this often (the other person may have just acted) */
const WATCH_EVERY_MS = 60 * 1000;

/**
 * Your loans (house or not). A server that doesn't have loans yet answers "not found": then this is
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
    | { kind: "remove"; id: string }
    | { kind: "wrong"; id: string; message?: string }
    | { kind: "addPayment"; id: string; payload: PaymentPayload }
    | { kind: "editPayment"; id: string; paymentId: string; payload: EditPaymentPayload }
    | { kind: "deletePayment"; id: string; paymentId: string };

function run(a: Action): Promise<unknown> {
    switch (a.kind) {
        case "add":
            return LoanApi.add(a.payload);
        case "edit":
            return LoanApi.edit(a.id, a.payload);
        case "remove":
            return LoanApi.remove(a.id);
        case "wrong":
            return LoanApi.wrong(a.id, a.message);
        case "addPayment":
            return LoanApi.addPayment(a.id, a.payload);
        case "editPayment":
            return LoanApi.editPayment(a.id, a.paymentId, a.payload);
        case "deletePayment":
            return LoanApi.deletePayment(a.id, a.paymentId);
    }
}

/** No answer at all from the server: no internet (or the server can't be reached) */
export const noAnswer = (e: any) => !e?.response;

/**
 * Why a loan change didn't save, in plain words. With no internet nothing was sent, so it says so (the
 * sheet keeps what was typed, and its button is the "try again"); otherwise the server's own reason
 * ("That's more than the $40 left", a form check), like the other screens.
 */
export function loanErrorText(e: any, notDone = "this wasn't saved"): string {
    if (noAnswer(e)) return `No internet, so ${notDone}. Try again when you're back online.`;
    return saveErrorText(e);
}

/** Every loan action; the list is re-read after it, whether it worked or not (someone else may have changed it). */
export function useLoanAction() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: run,
        onSettled: () => queryClient.invalidateQueries({ queryKey: loanKeys.list }),
    });
}
