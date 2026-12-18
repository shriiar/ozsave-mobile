// src/modules/spending/api.ts
// Spending pattern: what you usually spend outside your bills, worked out by the server from the costs you
// log. It only learns from weeks that look properly logged, sets big one-offs aside, and shows a range.
// The dashboard card ("this week vs your usual"), the pattern page and Goals all use the same numbers.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../../lib/api";

type ApiEnvelope<T> = { statusCode: number; message: string; data: T };

/** learning: under 2 normal weeks · building: 2–4 · solid: 5+ · stale: nothing logged for 3+ weeks */
export type PatternStatus = "learning" | "building" | "solid" | "stale";

export type PatternCategory = {
    category: string;
    /** weekly: most weeks (groceries) · now_and_then: every so often (a trip) */
    kind: "weekly" | "now_and_then";
    /** Usual a week (weekly), or spread over the weeks (now_and_then) */
    weekly: number;
    /** The high end of a usual week for it */
    weeklyHigh: number;
    /** How many a usual week (weekly) */
    timesPerWeek: number;
    /** A single cost (weekly), or one time it happens (now_and_then) */
    typicalCost: number;
    /** About every how many weeks (now_and_then) */
    everyWeeks: number | null;
    /** The name, when one clearly stands out ("Uber Eats") */
    topName: string | null;
};

export type SpendingPattern = {
    status: PatternStatus;
    /** Weeks the usual is based on */
    normalWeeks: number;
    weeksLooked: number;
    lastLoggedDay: string | null;
    /** Every-week spending in a usual week (null while learning) */
    usualWeek: { low: number; typical: number; high: number } | null;
    /** Now-and-then spending, spread per week */
    nowAndThenWeekly: number;
    categories: PatternCategory[];
    /** Big buys set aside (counted: the person said to count it as usual spending) */
    oneOffs: { _id: string; name: string; category: string; date: string; amount: number; counted: boolean }[];
    thisWeek: {
        /** Monday */
        from: string;
        /** Sunday */
        to: string;
        /** Everyday spending so far, one-offs left out */
        spent: number;
        expectedByToday: { low: number; high: number } | null;
        pace: "faster" | "on_track" | "quieter" | null;
        /** Categories already past the top of their usual week (at most 2); `usual` is the typical week */
        above: { category: string; spent: number; usual: number }[];
        oneOffs: { _id: string; name: string; amount: number }[];
        /** Now-and-then spending so far */
        nowAndThen: number;
    };
    /** Last week looked light: ask "Was it a normal week?" */
    check: { weekStart: string; reason: "nothing_logged" | "few_days" | "missing_category"; category: string | null } | null;
    looksMonthly: { name: string; category: string; amount: number; lastDate: string }[];
};

export type WeekAnswer = "quiet" | "missed" | "added";

export const SpendingApi = {
    get: () => apiRequest<ApiEnvelope<SpendingPattern>>("GET", "/spending-pattern").then((r) => r.data),
    answerWeek: (weekStart: string, answer: WeekAnswer, amount?: number) =>
        apiRequest<ApiEnvelope<SpendingPattern>>("POST", `/spending-pattern/weeks/${weekStart}`, { answer, ...(amount ? { amount } : {}) }).then((r) => r.data),
    chooseOneOff: (costId: string, counted: boolean) =>
        apiRequest<ApiEnvelope<SpendingPattern>>("POST", `/spending-pattern/one-offs/${costId}`, { counted }).then((r) => r.data),
};

export const SPENDING_KEY = ["spendingPattern"] as const;

export function useSpendingPattern() {
    return useQuery({
        queryKey: SPENDING_KEY,
        queryFn: SpendingApi.get,
        placeholderData: (prev) => prev,
        staleTime: 60 * 1000,
        retry: 1,
    });
}

/** Answers come back with the new pattern; goals plan with it, so they refresh too */
function usePatternMutation<V>(fn: (v: V) => Promise<SpendingPattern>) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: fn,
        onSuccess: (data) => {
            queryClient.setQueryData(SPENDING_KEY, data);
            queryClient.invalidateQueries({ queryKey: ["goals"], refetchType: "active" });
        },
    });
}

export const useAnswerWeek = () =>
    usePatternMutation((v: { weekStart: string; answer: WeekAnswer; amount?: number }) => SpendingApi.answerWeek(v.weekStart, v.answer, v.amount));
export const useChooseOneOff = () => usePatternMutation((v: { costId: string; counted: boolean }) => SpendingApi.chooseOneOff(v.costId, v.counted));

/* ---------- wording shared by the card and the page ---------- */

const down10 = (n: number) => Math.floor(n / 10) * 10;
const up10 = (n: number) => Math.ceil(n / 10) * 10;

const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The week's real dates: "Mon 14 – Sun 20 Dec", or "Mon 29 Dec – Sun 4 Jan" across a month */
export function weekDates(from: string, to: string) {
    const part = (ymd: string) => {
        const [y, m, d] = ymd.split("-").map(Number);
        return { day: DAY_SHORT[new Date(y, m - 1, d).getDay()], d, month: MONTH_SHORT[m - 1] };
    };
    const a = part(from);
    const b = part(to);
    return a.month === b.month ? `${a.day} ${a.d} – ${b.day} ${b.d} ${b.month}` : `${a.day} ${a.d} ${a.month} – ${b.day} ${b.d} ${b.month}`;
}

/** "$180–$240", rounded out to $10 so it reads as the guide it is ("about $140" when that's all it is) */
export function rangeText(u: { low: number; high: number }) {
    const lo = down10(u.low);
    const hi = Math.max(up10(u.high), lo + 10);
    return `$${lo.toLocaleString("en-AU")}–$${hi.toLocaleString("en-AU")}`;
}

/** "$64", whole dollars */
export const dollars = (n: number) => `$${Math.round(Number.isFinite(n) ? n : 0).toLocaleString("en-AU")}`;

export const PACE_LABEL: Record<NonNullable<SpendingPattern["thisWeek"]["pace"]>, string> = {
    on_track: "On track",
    faster: "Spending faster than usual",
    quieter: "Quieter than usual",
};

/** Why last week looked light, in a few words */
export function checkReason(c: NonNullable<SpendingPattern["check"]>, label: (cat: string) => string) {
    if (c.reason === "nothing_logged") return "Nothing was logged last week.";
    if (c.reason === "missing_category" && c.category) return `You usually log ${label(c.category).toLowerCase()}, but none last week.`;
    return "Fewer costs than usual were logged last week.";
}

/* ---------- Add Cost name hints ---------- */

/** A name you've used in the last 6 months, spelled the way you usually do, with its usual category */
export type CostName = { name: string; category: string; count: number };

/** Under the spending key, so adding a cost refreshes it with everything else */
export function useCostNames(enabled: boolean) {
    return useQuery({
        queryKey: [...SPENDING_KEY, "names"],
        queryFn: () => apiRequest<ApiEnvelope<CostName[]>>("GET", "/spending-pattern/names").then((r) => r.data),
        enabled,
        staleTime: 5 * 60 * 1000,
        retry: 1,
    });
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Names that start with what's typed, or have a word that does ("eats" finds "Uber Eats"); most used first.
 *  The one already typed in full isn't offered again. */
export function matchNames(names: CostName[], typed: string, max = 3): CostName[] {
    const q = plain(typed);
    if (!q) return [];
    return names
        .filter((n) => {
            const whole = plain(n.name);
            if (!whole || whole === q) return false;
            return whole.startsWith(q) || n.name.toLowerCase().split(/[^a-z0-9]+/).some((w) => w && w.startsWith(q));
        })
        .slice(0, max);
}

/* ---------- "Add it as a bill?" ---------- */

export type LooksMonthly = SpendingPattern["looksMonthly"][number];

const pad = (n: number) => String(n).padStart(2, "0");

/** n months after a 'YYYY-MM-DD', kept inside the month (31 Jan + 1 → 28 Feb) */
function monthsAfter(ymd: string, n: number) {
    const [y, m, d] = ymd.split("-").map(Number);
    const first = new Date(y, m - 1 + n, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    return `${first.getFullYear()}-${pad(first.getMonth() + 1)}-${pad(Math.min(d, last))}`;
}

/** Add Bill filled in from a cost logged every month: due next on the first month-day on or after today */
export function billPresetFor(m: LooksMonthly) {
    const now = new Date();
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    let startDate = today;
    for (let k = 1; k <= 24; k++) {
        const next = monthsAfter(m.lastDate, k);
        if (next >= today) {
            startDate = next;
            break;
        }
    }
    return { name: m.name, amount: m.amount, category: m.category, startDate };
}
