// src/modules/goals/format.ts
// How goals read and look: state badges, icons, dates and the plain-English lines under each goal.
import { useMemo } from "react";
import type { Ionicons } from "@expo/vector-icons";
import type { Goal, GoalState } from "./api";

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

/** "2 weeks early", "3 days early" */
function earlyBy(reach: string, deadline: string) {
    const days = daysBetween(reach, deadline);
    if (days >= 14) return `${Math.floor(days / 7)} weeks early`;
    if (days >= 7) return "a week early";
    if (days > 1) return `${days} days early`;
    return days === 1 ? "a day early" : "right on time";
}

export const STATE_LABEL: Record<GoalState, string> = {
    reached: "Reached",
    on_track: "On track",
    tight: "Tight",
    short: "Short",
    past: "Date passed",
};

/** The one line that says where it's heading */
export function goalHeadline(g: Goal): string {
    switch (g.state) {
        case "reached":
            return g.daysLeft < 0
                ? `You made it! You had the full ${moneyShort(g.target)} by ${shortDate(g.deadline)}.`
                : `You have the full ${moneyShort(g.target)}.`;
        case "on_track":
            return g.reachDate
                ? `You'll have ${moneyShort(g.target)} by ${shortDate(g.reachDate)}, ${earlyBy(g.reachDate, g.deadline)}.`
                : `You're on track for ${shortDate(g.deadline)}.`;
        case "tight":
            return "You'll just make it if your spending stays steady.";
        case "short":
            return `At this pace you'll have ${moneyShort(g.projected)} by ${shortDate(g.deadline)}.`;
        case "past":
            return `The date passed. You got ${moneyShort(g.saved)} of ${moneyShort(g.target)}.`;
    }
}

/** The badge: "On track", "$900 short" */
export function badgeText(g: Goal) {
    return g.state === "short" ? `${moneyShort(g.gap)} short` : STATE_LABEL[g.state];
}

export type GoalColors = { fg: string; bg: string; bar: string };

export function useStateColors(isDark: boolean) {
    return useMemo<Record<GoalState, GoalColors>>(
        () => ({
            reached: { fg: isDark ? "#30D158" : "#248A3D", bg: isDark ? "rgba(48,209,88,0.16)" : "rgba(52,199,89,0.14)", bar: isDark ? "#30D158" : "#34C759" },
            on_track: { fg: isDark ? "#30D158" : "#248A3D", bg: isDark ? "rgba(48,209,88,0.16)" : "rgba(52,199,89,0.14)", bar: isDark ? "#30D158" : "#34C759" },
            tight: { fg: isDark ? "#FFD60A" : "#B45309", bg: isDark ? "rgba(255,214,10,0.14)" : "rgba(255,149,0,0.14)", bar: isDark ? "#FFD60A" : "#FF9500" },
            short: { fg: isDark ? "#FF6961" : "#D70015", bg: isDark ? "rgba(255,105,97,0.16)" : "rgba(255,59,48,0.12)", bar: isDark ? "#FF453A" : "#FF3B30" },
            past: { fg: isDark ? "rgba(235,235,245,0.6)" : "#6B7280", bg: isDark ? "rgba(118,118,128,0.24)" : "rgba(118,118,128,0.12)", bar: isDark ? "rgba(235,235,245,0.4)" : "#8E8E93" },
        }),
        [isDark]
    );
}

/** 0–1, how full the bar is */
export const progressOf = (g: Goal) => (g.target > 0 ? Math.max(0, Math.min(1, g.saved / g.target)) : 0);
