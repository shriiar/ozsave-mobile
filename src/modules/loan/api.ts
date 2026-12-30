// src/modules/loan/api.ts
// Loans between two housemates ("I lent Cara $1,000"). They are kept apart from the house balance,
// costs, spending and goals: only the lender and the borrower ever see one.
//   - The lender adds it; it counts once the borrower confirms it ("Yes, that's right").
//   - "Not right" sends it back to the lender to change and send again, or cancel.
//   - Paying back, in parts: the borrower says "I paid $200" and the lender accepts or rejects it,
//     or the lender records "Cara paid me back $200" (counts at once). One waiting payback at a time.
//   - The lender can let the rest go ("Forget the rest").
import { apiRequest } from "../../lib/api";

export type LoanStatus = "waiting" | "declined" | "active" | "repaid" | "forgiven";
export type PaybackStatus = "waiting" | "accepted" | "rejected";

export type Payback = {
    _id: string;
    amount: number; // dollars
    amountCents: number;
    date: string;
    status: PaybackStatus;
    note: string | null;
    /** entered by me (the lender's "paid me back", or the borrower's "I paid") */
    byMe: boolean;
    respondedAt: string | null;
};

export type Loan = {
    _id: string;
    /** me on this loan */
    role: "lender" | "borrower";
    /** the other person */
    other: { _id: string; name: string };
    status: LoanStatus;
    amount: number;
    amountCents: number;
    paid: number;
    paidCents: number;
    forgiven: number;
    forgivenCents: number;
    left: number;
    leftCents: number;
    note: string | null;
    /** pay back by, YYYY-MM-DD */
    dueDate: string | null;
    createdAt: string;
    respondedAt: string | null;
    closedAt: string | null;
    clientId?: string;
    /** newest first */
    paybacks: Payback[];
};

export type Loans = { lent: Loan[]; borrowed: Loan[] };

export type AddLoanPayload = { borrower: string; amount: number; notes?: string; dueDate?: string | null; clientId?: string };
export type EditLoanPayload = { amount?: number; notes?: string; dueDate?: string | null };
export type PaybackPayload = { amount: number; notes?: string };

type Envelope<T> = { data: T };
const data = <T,>(r: Envelope<T>) => r.data;

export const LoanApi = {
    list: () => apiRequest<Envelope<Loans>>("GET", "/loans").then(data),

    // the lender
    add: (p: AddLoanPayload) => apiRequest<Envelope<Loan>>("POST", "/loans/add", p).then(data),
    edit: (id: string, p: EditLoanPayload) => apiRequest<Envelope<Loan>>("PUT", `/loans/${id}`, p).then(data),
    cancel: (id: string) => apiRequest("DELETE", `/loans/${id}`),
    received: (id: string, p: PaybackPayload) => apiRequest("POST", `/loans/${id}/received`, p),
    acceptPayback: (id: string, paybackId: string) => apiRequest("PUT", `/loans/${id}/paybacks/${paybackId}/accept`),
    rejectPayback: (id: string, paybackId: string) => apiRequest("PUT", `/loans/${id}/paybacks/${paybackId}/reject`),
    removePayback: (id: string, paybackId: string) => apiRequest("DELETE", `/loans/${id}/paybacks/${paybackId}/counted`),
    forgive: (id: string) => apiRequest("PUT", `/loans/${id}/forgive`),

    // the borrower
    confirm: (id: string) => apiRequest("PUT", `/loans/${id}/confirm`),
    decline: (id: string) => apiRequest("PUT", `/loans/${id}/decline`),
    askPayback: (id: string, p: PaybackPayload) => apiRequest("POST", `/loans/${id}/paybacks`, p),
    cancelPayback: (id: string, paybackId: string) => apiRequest("DELETE", `/loans/${id}/paybacks/${paybackId}`),
};
