// Instant saves for bills: the row a new or edited bill will have, worked out on the phone the way the
// server does it, so the list can change the moment Save is tapped. No React here, so it can be tested.
import { TEMP_ID_PREFIX, newClientId } from "../../lib/optimisticSave";

/** The parts of a bill list row these helpers read and write (BillingRow in ./api) */
export type BillRowLike = {
    _id: string;
    name: string;
    amount: number;
    amountCents: number;
    frequency: string;
    startDate: string;
    nextRunAt: string;
    lastRunAt: string | null;
    endDate: string | null;
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
    category?: string;
    paidBy?: string;
    sharedBy?: string[];
    clientId?: string | null;
};

/** What the Add bill sheet sends (AddBillingPayload in ./api) */
export type NewBillPayload = {
    name: string;
    amount: number;
    category: string;
    frequency: string;
    startDate: string;
    endDate?: string;
    paidBy?: string;
    sharedBy?: string[];
    clientId?: string;
};

/** What the Edit bill sheet sends (EditBillingPayload in ./api) */
export type BillEditPayload = {
    name?: string;
    amount?: number;
    category?: string;
    endDate?: string | null;
    nextRunAt?: string;
    isActive?: boolean;
    paidBy?: string;
    sharedBy?: string[];
    notes?: string;
};

/** The list's filters and order (the query key's params) */
export type BillListParams = {
    paidBy?: string;
    frequency?: string;
    from?: string; // YYYY-MM-DD
    to?: string;
    sortBy?: string;
    sortOrder?: 1 | -1;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** The server's days are UTC days: midnight UTC of the day this falls on */
export function utcStartOfDay(iso: string): string {
    const d = new Date(iso);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())).toISOString();
}
/** The last moment of that UTC day */
export function utcEndOfDay(iso: string): string {
    const d = new Date(iso);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59, 999)).toISOString();
}

/**
 * The row a new bill will have once the server has saved it. The server starts every new bill with its
 * first charge on the start date (midnight UTC), and an end date at the end of that day. Left out
 * paidBy/sharedBy = just you.
 */
export function newBillRow(p: NewBillPayload, me: string, now: Date = new Date()): BillRowLike {
    const amount = Number(p.amount) || 0;
    const paidBy = p.paidBy ?? me;
    const sharedBy = p.sharedBy?.length ? p.sharedBy.map(String) : [String(paidBy)];
    const start = utcStartOfDay(p.startDate);
    const end = p.endDate ? utcEndOfDay(p.endDate) : null;
    const tag = p.clientId ?? newClientId();
    const stamp = now.toISOString();
    return {
        _id: TEMP_ID_PREFIX + tag,
        clientId: tag,
        name: p.name,
        amount: round2(amount),
        amountCents: Math.round(amount * 100),
        frequency: p.frequency,
        category: p.category,
        startDate: start,
        nextRunAt: start,
        lastRunAt: null,
        endDate: end,
        isActive: !(end && start > end),
        paidBy: String(paidBy),
        sharedBy,
        createdAt: stamp,
        updatedAt: stamp,
    };
}

/** The row an edited bill will have. The server keeps new dates at midnight UTC of their day. */
export function editedBillRow<T extends BillRowLike>(old: T, p: BillEditPayload, now: Date = new Date()): T {
    const next: T = { ...old, updatedAt: now.toISOString() };
    if (p.name !== undefined) next.name = p.name;
    if (p.amount !== undefined) {
        next.amount = round2(Number(p.amount));
        next.amountCents = Math.round(Number(p.amount) * 100);
    }
    if (p.category !== undefined) next.category = p.category;
    if (p.isActive !== undefined) next.isActive = p.isActive;
    if (p.paidBy !== undefined) next.paidBy = String(p.paidBy);
    if (p.sharedBy !== undefined) next.sharedBy = p.sharedBy.map(String);
    if (p.nextRunAt) next.nextRunAt = utcStartOfDay(p.nextRunAt);
    if (p.endDate === null) next.endDate = null;
    else if (p.endDate) next.endDate = utcStartOfDay(p.endDate);
    // Rows from newer servers carry the notes (the edit sheet opens from them): keep them true
    if (p.notes !== undefined && "notes" in old) (next as any).notes = p.notes;
    return next;
}

const ymd = (iso: string) => new Date(iso).toISOString().slice(0, 10);

/**
 * Would the server put this bill in a list with these filters? (Bills you can see at all are yours or your
 * house's, which a bill you've just added or edited always is.) Dates filter on the start date, in UTC
 * days; with only one end of the range set, the other is today.
 */
export function billMatches(row: BillRowLike, params: BillListParams, todayUtcYmd: string): boolean {
    if (params.paidBy && String(row.paidBy ?? "") !== String(params.paidBy)) return false;
    if (params.frequency && row.frequency !== params.frequency) return false;
    let { from, to } = params;
    if (!from && to) from = todayUtcYmd;
    if (from && !to) to = todayUtcYmd;
    const day = ymd(row.startDate);
    if (from && day < from) return false;
    if (to && day > to) return false;
    return true;
}

/** The server's order for the list: the sort field, then the id, both in sortOrder (newest due first by default) */
export function billCompare(params: BillListParams) {
    const order = params.sortOrder === 1 ? 1 : -1;
    const by = params.sortBy ?? "nextRunAt";
    const value = (r: BillRowLike): number | string => {
        if (by === "amount") return r.amountCents ?? 0;
        if (by === "name") return (r.name ?? "").toLocaleLowerCase();
        if (by === "startDate") return Date.parse(r.startDate) || 0;
        return Date.parse(r.nextRunAt) || 0;
    };
    return (a: BillRowLike, b: BillRowLike): number => {
        const va = value(a);
        const vb = value(b);
        if (va !== vb) return (va < vb ? -1 : 1) * order;
        if (a._id === b._id) return 0;
        return (a._id < b._id ? -1 : 1) * order;
    };
}
