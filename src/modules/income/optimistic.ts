// src/modules/income/optimistic.ts
// Instant saves on the Income tab: what a new or changed income row looks like before the server has
// answered, whether it belongs in a filtered list and where it sits, and how the top of the tab (paydays to
// check, your pays, what's coming up) changes when a payday is answered or a pay is changed. All of it
// mirrors the server (backend income.service getIncomesCursor, pay.service overview); everything reloads
// from the server once the save is done, so any small difference only shows for a moment.
//
// No React or app imports, so it can be tested on its own (tests/optimistic).
import { TEMP_ID_PREFIX, newClientId } from "../../lib/optimisticSave";

/** The parts of an income list row (IncomeRow in ./api) worked out here */
export type IncomeRowLike = {
    _id: string;
    name: string;
    date: string; // ISO
    amount: number;
    amountCents: number;
    status: "confirmed" | "pending" | "ignored";
    source: "manual" | "import" | "estimate";
    incomeType?: "tfn" | "abn" | "cash";
    tags: string[];
    pay?: string | null;
    payday?: string | null;
    notes?: string | null;
    clientId?: string | null;
};

/** What the Add sheet sends for one-off money (AddIncomePayload in ./api) */
export type NewIncomeItem = {
    name: string;
    amount: number;
    date?: string; // ISO
    notes?: string;
    source?: string;
    incomeType?: "tfn" | "abn" | "cash";
    tags?: string[];
    clientId?: string;
};

/** What the edit sheet sends (EditIncomePayload in ./api) */
export type IncomeEditPayload = {
    name?: string;
    amount?: number;
    date?: string; // ISO
    notes?: string | null;
};

/** The list's filters and order, as in its query key (useInfiniteIncomes) */
export type IncomeListParams = {
    status?: "received" | "pending" | "missed" | "all" | string;
    source?: string;
    incomeType?: string;
    from?: string; // YYYY-MM-DD
    to?: string; // YYYY-MM-DD
    sortBy?: "date" | "amount" | "name" | string;
    sortOrder?: 1 | -1 | number;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** The day a date is on as the server sees it (it stores and filters by UTC days) */
export function utcDay(iso: string): string {
    const d = new Date(iso);
    return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : "";
}

/** A 'YYYY-MM-DD' day as the server stores it (that day's UTC midnight) */
export const dayToIso = (ymd: string) => `${ymd}T00:00:00.000Z`;

/**
 * The row new one-off money will have once the server has saved it. today: YYYY-MM-DD in Australia
 * (the phone's own day): dated after it = still to come (pending), otherwise received.
 */
export function newIncomeRow(item: NewIncomeItem, today: string, now: Date = new Date()): IncomeRowLike {
    const amount = Number(item.amount) || 0;
    const date = item.date ?? now.toISOString();
    const pending = item.source === "estimate" || utcDay(date) > today;
    const tag = item.clientId ?? newClientId();
    return {
        _id: TEMP_ID_PREFIX + tag,
        clientId: tag,
        name: item.name,
        date,
        amount: round2(amount),
        amountCents: Math.round(amount * 100),
        status: pending ? "pending" : "confirmed",
        // the server's list calls money still to come "estimate"
        source: pending ? "estimate" : "manual",
        incomeType: item.incomeType ?? "tfn",
        tags: item.tags ?? [],
        pay: null,
        payday: null,
        notes: item.notes?.trim() || null,
    };
}

/** The row as it will be once the server has saved this edit */
export function editedIncomeRow<T extends IncomeRowLike>(old: T, payload: IncomeEditPayload): T {
    const amount = payload.amount != null && Number.isFinite(Number(payload.amount)) ? Number(payload.amount) : old.amount;
    return {
        ...old,
        name: payload.name ?? old.name,
        date: payload.date ?? old.date,
        amount: round2(amount),
        amountCents: Math.round(amount * 100),
        notes: payload.notes !== undefined ? payload.notes?.trim() || null : old.notes,
    };
}

/** Does this row show in a list with these filters? today: YYYY-MM-DD (UTC), for a range open at one end. */
export function incomeMatches(row: IncomeRowLike, params: IncomeListParams, today: string): boolean {
    const status = row.status ?? "confirmed";
    if (params.source === "estimate") {
        if (status !== "pending") return false;
    } else if (params.source && params.source !== "all") {
        if (row.source !== params.source || status === "pending") return false;
    }
    switch (params.status) {
        case "received":
            if (status === "pending" || status === "ignored") return false;
            break;
        case "pending":
            if (status !== "pending") return false;
            break;
        case "missed":
            if (status !== "ignored") return false;
            break;
        case "all":
            break;
        default:
            if (status === "ignored") return false;
    }
    if (params.incomeType && params.incomeType !== "all" && (row.incomeType ?? "tfn") !== params.incomeType) return false;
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
export function incomeCompare(params: IncomeListParams): (a: IncomeRowLike, b: IncomeRowLike) => number {
    const order = Number(params.sortOrder) === 1 ? 1 : -1;
    const sortBy = params.sortBy === "amount" || params.sortBy === "name" ? params.sortBy : "date";
    const byId = (a: IncomeRowLike, b: IncomeRowLike) => (String(a._id) < String(b._id) ? -1 : String(a._id) > String(b._id) ? 1 : 0);
    return (a, b) => {
        let c = 0;
        if (sortBy === "date") c = new Date(a.date).getTime() - new Date(b.date).getTime();
        else if (sortBy === "amount") c = a.amountCents - b.amountCents;
        else c = a.name.localeCompare(b.name, "en", { sensitivity: "base" });
        return (c || byId(a, b)) * order;
    };
}

/* ------------------------- the top of the tab (overview) ------------------------- */

/** A payday or one-off money not received yet (WaitingIncome in ./api) */
export type WaitingLike = {
    _id: string | null;
    name: string;
    amount: number;
    date: string; // YYYY-MM-DD
    payday?: string | null;
    pay?: string | null;
    notes?: string | null;
    status?: string;
    projected?: boolean;
    clientId?: string | null;
};

/** A pay (Pay in ./api) */
export type PayLike = {
    _id: string;
    name: string;
    amount: number;
    frequency: string;
    notes: string | null;
    stopped: boolean;
    stoppedOn: string | null;
    nextPayday: string | null;
    clientId?: string | null;
    updating?: boolean;
};

/** The top of the Income tab (IncomeOverview in ./api) */
export type OverviewLike<W extends WaitingLike = WaitingLike, P extends PayLike = PayLike> = {
    today: string;
    toConfirm: W[];
    toConfirmTotal: number;
    upcoming: W[];
    pays: P[];
    updating?: boolean;
};

/** How long ahead "coming up" looks (the server's UPCOMING_DAYS) */
export const UPCOMING_DAYS = 45;

const addDays = (ymd: string, days: number) => new Date(Date.parse(dayToIso(ymd)) + days * 86_400_000).toISOString().slice(0, 10);

/** Oldest first, as the server lists them */
function byDay(a: WaitingLike, b: WaitingLike) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return String(a._id ?? "") < String(b._id ?? "") ? -1 : String(a._id ?? "") > String(b._id ?? "") ? 1 : 0;
}
const total = (items: WaitingLike[]) => round2(items.reduce((s, i) => s + (Number(i.amount) || 0), 0));

/** The payday (or one-off money) answered: it leaves "check your pay". Also says where it was, to put it back. */
export function withoutWaiting<O extends OverviewLike>(ov: O, id: string): { next: O; item: O["toConfirm"][number] | null; index: number } {
    const index = ov.toConfirm.findIndex((i) => String(i._id) === String(id));
    if (index < 0) return { next: ov, item: null, index: -1 };
    const toConfirm = ov.toConfirm.filter((_, i) => i !== index);
    return { next: { ...ov, toConfirm, toConfirmTotal: total(toConfirm) }, item: ov.toConfirm[index], index };
}

/** A payday whose answer couldn't be saved: back in "check your pay", where it was */
export function withWaitingBack<O extends OverviewLike>(ov: O, item: O["toConfirm"][number], index: number): O {
    if (ov.toConfirm.some((i) => String(i._id) === String(item._id))) return ov;
    const toConfirm = [...ov.toConfirm];
    toConfirm.splice(Math.max(0, Math.min(index, toConfirm.length)), 0, item);
    return { ...ov, toConfirm, toConfirmTotal: total(toConfirm) };
}

/** New one-off money dated ahead: shows under "coming up" (within the next weeks, as the server's list) */
export function withUpcoming<O extends OverviewLike>(ov: O, item: O["upcoming"][number]): O {
    if (item.date > addDays(ov.today, UPCOMING_DAYS)) return ov;
    return { ...ov, upcoming: [...ov.upcoming.filter((u) => !(u._id && u._id === item._id)), item].sort(byDay) };
}

/** Take something out of "coming up" by id */
export function withoutUpcoming<O extends OverviewLike>(ov: O, id: string): O {
    const upcoming = ov.upcoming.filter((u) => String(u._id) !== String(id));
    return upcoming.length === ov.upcoming.length ? ov : { ...ov, upcoming };
}

/** The income row a payday becomes once it's received (the list shows it straight away) */
export function receivedIncomeRow(item: WaitingLike & { _id: string }, body: { amount?: number; date?: string; notes?: string | null }): IncomeRowLike {
    const amount = body.amount != null && Number.isFinite(Number(body.amount)) ? Number(body.amount) : Number(item.amount) || 0;
    return {
        _id: item._id,
        name: item.name,
        date: dayToIso(body.date ?? item.date),
        amount: round2(amount),
        amountCents: Math.round(amount * 100),
        status: "confirmed",
        source: "manual",
        incomeType: "tfn",
        tags: [],
        pay: item.pay ?? null,
        payday: item.payday ?? null,
        notes: body.notes !== undefined ? body.notes?.trim() || null : item.notes ?? null,
    };
}

/** A change to a pay, as PayModal sends it */
export type PayChange = { name?: string; amount?: number; notes?: string | null; frequency?: string; nextPayday?: string };

/**
 * A pay as it will be after this change, and whether what's coming up has to be worked out again by the
 * server. The next payday is only known for sure when it's after today (a payday of today becomes a
 * "check your pay" card and the next one is later), so then it's shown, otherwise "Updating…".
 */
export function changedPay<P extends PayLike>(pay: P, change: PayChange, today: string): { pay: P; reschedule: boolean } {
    const reschedule = change.frequency != null || change.nextPayday != null;
    const next: P = {
        ...pay,
        name: change.name ?? pay.name,
        amount: change.amount != null ? round2(Number(change.amount)) : pay.amount,
        notes: change.notes !== undefined ? change.notes?.trim() || null : pay.notes,
    };
    if (reschedule) {
        if (change.frequency != null) next.frequency = change.frequency;
        const day = change.nextPayday ?? null;
        next.nextPayday = day && day > today ? day : pay.nextPayday;
        next.updating = !(day && day > today);
    }
    return { pay: next, reschedule };
}

/** A new pay, shown with a stand-in id until the server has set it up */
export function newPay(payload: { name: string; amount: number; frequency: string; nextPayday: string; notes?: string | null; clientId?: string }, today: string): PayLike {
    const tag = payload.clientId ?? newClientId();
    const known = payload.nextPayday > today;
    return {
        _id: TEMP_ID_PREFIX + tag,
        clientId: tag,
        name: payload.name,
        amount: round2(Number(payload.amount) || 0),
        frequency: payload.frequency,
        notes: payload.notes?.trim() || null,
        stopped: false,
        stoppedOn: null,
        nextPayday: known ? payload.nextPayday : null,
        updating: !known,
    };
}

/**
 * Put a pay into the overview (in its place, or at the end when new). A name or amount change also shows
 * on the paydays worked out ahead from it; a new schedule means what's coming up is worked out again
 * (`reschedule`: "Updating…" until the overview reloads).
 */
export function withPay<O extends OverviewLike>(ov: O, pay: O["pays"][number], opts: { reschedule?: boolean; at?: number } = {}): O {
    const index = ov.pays.findIndex((p) => String(p._id) === String(pay._id));
    const pays = [...ov.pays];
    if (index >= 0) pays[index] = pay;
    else pays.splice(opts.at != null ? Math.max(0, Math.min(opts.at, pays.length)) : pays.length, 0, pay);
    const upcoming = ov.upcoming.map((u) =>
        u.projected && String(u.pay) === String(pay._id) ? { ...u, name: pay.name, amount: pay.amount } : u
    );
    return { ...ov, pays, upcoming, ...(opts.reschedule ? { updating: true } : {}) };
}

/** Stopped today: no more paydays after today, so none worked out ahead */
export function stoppedPay<P extends PayLike>(pay: P, today: string): P {
    return { ...pay, stopped: true, stoppedOn: today, nextPayday: null, updating: false };
}
export function withoutProjected<O extends OverviewLike>(ov: O, payId: string): O {
    return { ...ov, upcoming: ov.upcoming.filter((u) => !(u.projected && String(u.pay) === String(payId))) };
}

/** Started again from a payday you picked (see changedPay for when the next payday is known) */
export function resumedPay<P extends PayLike>(pay: P, nextPayday: string, today: string): P {
    const known = nextPayday > today;
    return { ...pay, stopped: false, stoppedOn: null, nextPayday: known ? nextPayday : null, updating: !known };
}

/** What deleting a pay takes away: the pay, and its paydays not received (to check, and coming up) */
export type RemovedPay<O extends OverviewLike> = { pay: O["pays"][number]; index: number; toConfirm: O["toConfirm"]; upcoming: O["upcoming"] };

export function withoutPay<O extends OverviewLike>(ov: O, payId: string): { next: O; removed: RemovedPay<O> | null } {
    const index = ov.pays.findIndex((p) => String(p._id) === String(payId));
    if (index < 0) return { next: ov, removed: null };
    const mine = (w: WaitingLike) => String(w.pay) === String(payId);
    const toConfirm = ov.toConfirm.filter((w) => !mine(w));
    return {
        next: { ...ov, pays: ov.pays.filter((_, i) => i !== index), toConfirm, toConfirmTotal: total(toConfirm), upcoming: ov.upcoming.filter((w) => !mine(w)) },
        removed: { pay: ov.pays[index], index, toConfirm: ov.toConfirm.filter(mine) as O["toConfirm"], upcoming: ov.upcoming.filter(mine) as O["upcoming"] },
    };
}

/** A delete that couldn't be saved: the pay and its paydays come back */
export function withPayBack<O extends OverviewLike>(ov: O, removed: RemovedPay<O>): O {
    const has = (list: WaitingLike[], w: WaitingLike) => list.some((x) => (w._id ? x._id === w._id : x.pay === w.pay && x.date === w.date));
    const toConfirm = [...ov.toConfirm, ...removed.toConfirm.filter((w) => !has(ov.toConfirm, w))].sort(byDay);
    const upcoming = [...ov.upcoming, ...removed.upcoming.filter((w) => !has(ov.upcoming, w))].sort(byDay);
    const back = withPay(ov, removed.pay, { at: removed.index });
    return { ...back, toConfirm, toConfirmTotal: total(toConfirm), upcoming };
}

/** Is something with this tag (clientId) in the overview? Used after a save that got no answer. */
export function tagInOverview(ov: OverviewLike | undefined, tag: string): boolean {
    if (!ov || !tag) return false;
    return [...ov.pays, ...ov.toConfirm, ...ov.upcoming].some((x) => x.clientId === tag);
}
