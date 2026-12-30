// src/modules/cost/optimistic.ts
// Instant edits on the Costs list: what an edited row looks like before the server has answered, whether
// it still belongs in a filtered list, and where it sits in the list's order. All of it mirrors the
// server's cost list (backend cost.service getCostsCursor); the list reloads from the server once the save
// is done, so any small difference only shows for a moment.
//
// No React or app imports, so it can be tested on its own (tests/optimistic).

/** The parts of a cost list row (CostRow in ./api) worked out here */
export type CostRowLike = {
    _id: string;
    name: string;
    category: string;
    date: string; // ISO
    amount: number;
    amountCents: number;
    userShare: number;
    paidBy?: string;
    sharedCount?: number;
    includesMe?: boolean;
    clientId?: string | null;
};

/** What the Add sheet sends for each new cost (CostItemPayload in ./api) */
export type NewCostItem = {
    name: string;
    amount: number;
    category: string;
    paidBy?: string;
    sharedBy?: string[];
    date?: string; // ISO
    clientId?: string;
};

/** The id a new cost's row has until the server has saved it */
export const TEMP_ID_PREFIX = "temp-";
export const isTempCostId = (id: string) => String(id).startsWith(TEMP_ID_PREFIX);

/** A made-up tag for a new cost (letters, digits, - and _ only, as the server wants) */
export function newClientId(): string {
    return `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/** What the edit sheet sends (CostApi.updateCost) */
export type CostEditPayload = {
    name?: string;
    amount?: number;
    category?: string;
    paidBy?: string;
    sharedBy?: string[];
    date?: string; // ISO
    notes?: string;
};

/** The list's filters and order, as in its query key (useInfiniteCosts) */
export type CostListParams = {
    paidBy?: string;
    isOnlyUserCost?: boolean;
    category?: string;
    from?: string; // YYYY-MM-DD
    to?: string; // YYYY-MM-DD
    sortBy?: "date" | "amount" | "name" | string;
    sortOrder?: 1 | -1 | number;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** The row as it will be once the server has saved this edit. me: the signed-in person's id. */
export function editedCostRow<T extends CostRowLike>(old: T, payload: CostEditPayload, me: string): T {
    const amount = payload.amount != null && Number.isFinite(Number(payload.amount)) ? Number(payload.amount) : old.amount;
    const sharedCount = payload.sharedBy ? payload.sharedBy.length : old.sharedCount;
    const includesMe = payload.sharedBy ? payload.sharedBy.map(String).includes(String(me)) : old.includesMe;
    const row: T = {
        ...old,
        name: payload.name ?? old.name,
        category: payload.category ?? old.category,
        date: payload.date ?? old.date,
        amount: round2(amount),
        amountCents: Math.round(amount * 100),
        paidBy: payload.paidBy ?? old.paidBy,
        sharedCount,
        includesMe,
    };
    // Your share: the amount split evenly between everyone on it, or nothing if you're not on it (as the server)
    row.userShare = includesMe && sharedCount ? round2(amount / sharedCount) : includesMe === false ? 0 : old.userShare;
    return row;
}

/** The row a new cost will have once the server has saved it. Left out paidBy/sharedBy = just you. */
export function newCostRow(item: NewCostItem, me: string, now: Date = new Date()): CostRowLike {
    const amount = Number(item.amount) || 0;
    const paidBy = item.paidBy ?? me;
    const sharedBy = item.sharedBy?.length ? item.sharedBy.map(String) : [String(paidBy)];
    const includesMe = sharedBy.includes(String(me));
    const tag = item.clientId ?? newClientId();
    return {
        _id: TEMP_ID_PREFIX + tag,
        clientId: tag,
        name: item.name,
        category: item.category,
        date: item.date ?? now.toISOString(),
        amount: round2(amount),
        amountCents: Math.round(amount * 100),
        userShare: includesMe ? round2(amount / sharedBy.length) : 0,
        paidBy: String(paidBy),
        sharedCount: sharedBy.length,
        includesMe,
    };
}

/** The day a cost is on, as the server's date filter sees it (it filters by UTC days) */
function utcDay(iso: string): string {
    const d = new Date(iso);
    return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : "";
}

/** Does this row still show in a list with these filters? today: YYYY-MM-DD (UTC), for a range open at one end. */
export function costMatches(row: CostRowLike, params: CostListParams, me: string, today: string): boolean {
    // Your list: costs you paid or share in
    if (String(row.paidBy) !== String(me) && !row.includesMe) return false;
    if (params.paidBy && String(row.paidBy) !== String(params.paidBy)) return false;
    if (params.isOnlyUserCost && String(row.paidBy) !== String(me)) return false;
    if (params.category && params.category !== "all" && row.category !== params.category) return false;
    if (params.from || params.to) {
        // Only one end set: the server runs the range up to (or from) today
        const from = params.from || today;
        const to = params.to || today;
        const day = utcDay(row.date);
        if (day < from || day > to) return false;
    }
    return true;
}

/** The list's order (as the server sorts it: by the chosen field, then by id, both the same way round) */
export function costCompare(params: CostListParams): (a: CostRowLike, b: CostRowLike) => number {
    const order = params.sortOrder === 1 ? 1 : -1;
    const sortBy = params.sortBy === "amount" || params.sortBy === "name" ? params.sortBy : "date";
    const byId = (a: CostRowLike, b: CostRowLike) => (String(a._id) < String(b._id) ? -1 : String(a._id) > String(b._id) ? 1 : 0);
    return (a, b) => {
        let c = 0;
        if (sortBy === "date") c = new Date(a.date).getTime() - new Date(b.date).getTime();
        else if (sortBy === "amount") c = a.amountCents - b.amountCents;
        else c = a.name.localeCompare(b.name, "en", { sensitivity: "base" });
        return (c || byId(a, b)) * order;
    };
}
