// src/modules/loan/api.ts
// Loans: money lent or borrowed ("I lent Cara $1,000", "I borrowed $50 from Mum"). They are kept apart
// from who owes whom, costs, spending and goals.
//   - A loan counts as soon as it's added. With a housemate, they see it too and get a notification.
//     With anyone else (just a name), only the person who added it sees it.
//   - Only the person who added it can change the total, note or date, or delete it. The other person
//     can tell them it's wrong (a message, nothing more).
//   - Payments count as soon as they're added, by either person. Each person can change or delete the
//     payments they added; the person who added the loan can change or delete any.
//   - Lowering the total to what's been paid marks it paid back.
// No house needed.
import { apiRequest } from "../../lib/api";

export type LoanStatus = "waiting" | "declined" | "active" | "repaid" | "forgiven";

export type Payback = {
    _id: string;
    amount: number; // dollars
    amountCents: number;
    /** when it was paid */
    date: string;
    note: string | null;
    /** I added it */
    byMe: boolean;
    /** who added it, when it wasn't me ("Cara Tester") */
    byName?: string;
    /** I can change or delete it (I added it, or I added the loan) */
    canChange?: boolean;
};

export type Loan = {
    _id: string;
    /** me on this loan */
    role: "lender" | "borrower";
    /** I added it: I can change the total, note and date, and delete it */
    mine?: boolean;
    /** the other person isn't in the app (just a name): only I see it */
    outside?: boolean;
    /** the other person (no _id when they aren't in the app) */
    other: { _id: string | null; name: string };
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
    closedAt: string | null;
    clientId?: string;
    /** "Maple St": it came from that house when someone left it (a copy each, only yours to update) */
    fromHouse?: string | null;
    /** what was still owed in "who owes whom" when someone left, not money lent */
    leftover?: boolean;
    /** newest first */
    paybacks: Payback[];
};

export type Loans = { lent: Loan[]; borrowed: Loan[] };

export type AddLoanPayload = {
    direction: "lent" | "borrowed";
    /** a housemate */
    person?: string;
    /** or anyone else, by name */
    name?: string;
    amount: number;
    notes?: string;
    dueDate?: string | null;
    clientId?: string;
};
export type EditLoanPayload = { amount?: number; notes?: string; dueDate?: string | null; name?: string };
export type PaymentPayload = { amount: number; notes?: string; date?: string };
export type EditPaymentPayload = { amount?: number; notes?: string; date?: string };

type Envelope<T> = { data: T };
const data = <T,>(r: Envelope<T>) => r.data;

export const LoanApi = {
    list: () => apiRequest<Envelope<Loans>>("GET", "/loans").then(data),
    add: (p: AddLoanPayload) => apiRequest<Envelope<Loan>>("POST", "/loans/add", p).then(data),
    edit: (id: string, p: EditLoanPayload) => apiRequest<Envelope<Loan>>("PUT", `/loans/${id}`, p).then(data),
    remove: (id: string) => apiRequest("DELETE", `/loans/${id}`),
    wrong: (id: string, message?: string) => apiRequest("POST", `/loans/${id}/wrong`, { message }),
    addPayment: (id: string, p: PaymentPayload) => apiRequest("POST", `/loans/${id}/payments`, p),
    editPayment: (id: string, paymentId: string, p: EditPaymentPayload) => apiRequest("PUT", `/loans/${id}/payments/${paymentId}`, p),
    deletePayment: (id: string, paymentId: string) => apiRequest("DELETE", `/loans/${id}/payments/${paymentId}`),
};
