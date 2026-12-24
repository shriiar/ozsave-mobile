// src/modules/goals/format.ts
// How goals read and look: state badges, icons, dates and the plain-English lines under each goal.
import { useMemo } from "react";
import type { Ionicons } from "@/src/components/Icon";
import type { Goal, GoalState, GoalSuggestion } from "./api";

export const GOAL_ICONS: { key: string; icon: keyof typeof Ionicons.glyphMap; label: string }[] = [
    { key: "savings", icon: "wallet-outline", label: "Savings" },
    { key: "laptop", icon: "laptop-outline", label: "Laptop" },
    { key: "phone", icon: "phone-portrait-outline", label: "Phone" },
    { key: "school", icon: "school-outline", label: "Study" },
    { key: "plane", icon: "airplane-outline", label: "Trip" },
    { key: "home", icon: "home-outline", label: "Home" },
    { key: "car", icon: "car-outline", label: "Car" },
    { key: "gift", icon: "gift-outline", label: "Gift" },
    { key: "medical", icon: "medkit-outline", label: "Health" },
    { key: "heart", icon: "heart-outline", label: "Other" },
];

export function goalIcon(key: string | null | undefined): keyof typeof Ionicons.glyphMap {
    return GOAL_ICONS.find((i) => i.key === key)?.icon ?? "flag-outline";
}

const CATEGORY_LABEL: Record<string, string> = {
    eating_out: "Eating out",
    shopping: "Shopping",
    entertainment: "Entertainment",
    travel: "Travel",
    personal_care: "Personal care",
    subscriptions: "Subscriptions",
};
export const categoryLabel = (c: string) => CATEGORY_LABEL[c] ?? c.replace(/_/g, " ");

export function money(n: number) {
    const v = Number.isFinite(n) ? n : 0;
    return `$${v.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** $2,000 or $2,000.50: no cents when there are none */
export function moneyShort(n: number) {
    const v = Number.isFinite(n) ? n : 0;
    const whole = Math.abs(v - Math.round(v)) < 0.005;
    return `$${v.toLocaleString("en-AU", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 })}`;
}

/** "12 Feb", or "12 Feb 2028" when it's not this year */
export function shortDate(ymd: string) {
    const [y, m, d] = ymd.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    const sameYear = y === new Date().getFullYear();
    return date.toLocaleDateString("en-AU", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
}

function daysBetween(a: string, b: string) {
    return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
}

export const STATE_LABEL: Record<GoalState, string> = {
    reached: "Ready",
    on_track: "On track",
    tight: "Tight",
    short: "Short",
    past: "Date passed",
};

/** A date without its year when it's within the coming months ("26 Jan"), with it otherwise */
export function nearDate(ymd: string) {
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const days = daysBetween(today, ymd);
    if (days < 0 || days > 300) return shortDate(ymd);
    const [y, m, d] = ymd.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
}

/** Whole dollars, rounded up (what to put aside, what's missing) */
const up = (n: number) => moneyShort(Math.ceil(n - 0.005));

/** The one sentence on a goal, with the part to notice in bold: [before, bold, after] */
export function goalSentence(g: Goal): [string, string, string] {
    const perPay = g.perPay != null && g.perPay > 0 ? `${up(g.perPay)} each pay` : null;
    switch (g.state) {
        case "short":
            return ["You'll have ", moneyShort(Math.floor(g.projected)), ` by ${nearDate(g.deadline)}`];
        case "tight":
            return perPay ? ["Put aside ", perPay, ` to make it by ${nearDate(g.deadline)}`] : ["Just makes it by ", nearDate(g.deadline), ""];
        case "on_track":
            return perPay
                ? ["Put aside ", perPay, ` and it's ready by ${nearDate(g.deadline)}`]
                : ["You'll have it by ", nearDate(g.reachDate ?? g.deadline), ""];
        case "reached":
            return ["You have the full ", moneyShort(g.target), ""];
        case "past":
            return ["You got ", moneyShort(Math.floor(g.saved)), ` of ${moneyShort(g.target)}`];
    }
}

/** The short line under the bar (goals still collecting) */
export const barLine = (g: Goal) => `${moneyShort(Math.floor(g.saved))} put aside of ${moneyShort(g.target)}`;

/** Goals that need something first: short, tight, on track, ready, then date passed; soonest first within each */
const ATTENTION: Record<GoalState, number> = { short: 0, tight: 1, on_track: 2, reached: 3, past: 4 };
export const byAttention = (a: Goal, b: Goal) => ATTENTION[a.state] - ATTENTION[b.state] || a.deadline.localeCompare(b.deadline);

/** Things to skip on a short goal, from the server (already filtered: each adds at least $20 or a tenth of the gap) */
export const suggestionsFor = (g: Goal): GoalSuggestion[] => g.suggestions ?? [];

/** What one of a category is called in "Skip 1 ___ a week" / "One fewer ___" */
const ONE_OF: Record<string, string> = {
    eating_out: "meal out",
    shopping: "shopping trip",
    entertainment: "night out",
    personal_care: "personal care buy",
    travel: "trip",
};

/** "Skip 1 Uber Eats a week" · "One fewer trip before 3 Mar" */
export function suggestionTitle(w: GoalSuggestion, deadline: string) {
    const thing = w.name ?? ONE_OF[w.category] ?? categoryLabel(w.category).toLowerCase();
    return w.kind === "skip_weekly" ? `Skip 1 ${thing} a week` : `One fewer ${thing} before ${nearDate(deadline)}`;
}

/** "About $15 each" · "About $120 each time" */
export const suggestionDetail = (w: GoalSuggestion) => `About ${moneyShort(Math.round(w.each))} ${w.kind === "skip_weekly" ? "each" : "each time"}`;

/** A lower amount the goal reaches by its date: what it will have, rounded down to $10. Only when more is still
 *  coming for it: "lower it to what you already have" isn't a plan (null then) */
export function lowerTo(g: Goal) {
    const p = Math.floor(g.projected);
    const amount = p >= 100 ? Math.floor(p / 10) * 10 : p;
    return amount > Math.floor(g.saved) && amount < g.target ? amount : null;
}

/** The badge: "On track", "$900 short" */
export function badgeText(g: Goal) {
    // Whole dollars, rounded up: with the "will have" amount rounded down, the two still add up to the goal
    return g.state === "short" ? `${up(g.gap)} short` : STATE_LABEL[g.state];
}

export type GoalColors = { fg: string; bg: string; bar: string };

export function useStateColors(isDark: boolean) {
    return useMemo<Record<GoalState, GoalColors>>(
        () => ({
            reached: { fg: isDark ? "#30D158" : "#248A3D", bg: isDark ? "rgba(48,209,88,0.16)" : "rgba(52,199,89,0.14)", bar: isDark ? "#30D158" : "#34C759" },
            on_track: { fg: isDark ? "#30D158" : "#248A3D", bg: isDark ? "rgba(48,209,88,0.16)" : "rgba(52,199,89,0.14)", bar: isDark ? "#30D158" : "#34C759" },
            tight: { fg: isDark ? "#FFD60A" : "#B45309", bg: isDark ? "rgba(255,214,10,0.14)" : "rgba(255,149,0,0.14)", bar: isDark ? "#FFD60A" : "#FF9500" },
            short: { fg: isDark ? "#FF6961" : "#D70015", bg: isDark ? "rgba(255,105,97,0.16)" : "rgba(255,59,48,0.12)", bar: isDark ? "#FF453A" : "#FF3B30" },
            past: { fg: isDark ? "rgba(235,235,245,0.6)" : "rgba(60,60,67,0.6)", bg: isDark ? "rgba(118,118,128,0.24)" : "rgba(118,118,128,0.12)", bar: isDark ? "rgba(235,235,245,0.4)" : "#8E8E93" },
        }),
        [isDark]
    );
}

/** Days before its date when a short goal turns red; before that it shows amber (behind, with time to catch up). */
export const GOAL_URGENT_DAYS = 30;

/** A goal's colours: a short goal is amber while there's time, red once its date is close. */
export function goalColors(colors: Record<GoalState, GoalColors>, g: Pick<Goal, "state" | "daysLeft">): GoalColors {
    if (g.state === "short" && g.daysLeft > GOAL_URGENT_DAYS) return colors.tight;
    return colors[g.state];
}

/** 0–1, how full the bar is */
export const progressOf = (g: Goal) => (g.target > 0 ? Math.max(0, Math.min(1, g.saved / g.target)) : 0);
