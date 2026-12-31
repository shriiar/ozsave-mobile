// "Needs your attention": the few things that want a tap now, in one place. Shows nothing when
// there's nothing (and the dashboard drops its heading too).
//   Ben says he paid you $10            › (to Balances below)
//   You owe $25 in the house            › (to Balances below)
//   Ben's loan is due back in 3 days  $50.00 › (opens that loan)
//   Paying Dana back was due on 28 Dec $45.00 › (red: the date has passed)
//   2 paydays to check                  › (Income)
//   Internet due tomorrow       $75.00  › (Bills)
//   Trip home's date passed             › (Goals)
//   MacBook Air is $772 short, 3 weeks left › (Goals)
import React, { useMemo } from "react";
import { View, Text, StyleSheet, Pressable } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@/src/components/Icon";
import { useTheme } from "../../../../context/ThemeContext";
import { useAuth } from "../../../../context/AuthContext";
import { typography } from "../../../../theme/typography";
import { useBalancesUpdating, useDashboardBalances } from "../../hooks/hook";
import { useSettlementRequests } from "../../../settlement/hooks";
import { useGoals } from "../../../goals/api";
import { GOAL_URGENT_DAYS, moneyShort } from "../../../goals/format";
import { useLoans } from "../../../loan/hooks";
import { isOpen, shortDate } from "../../../loan/format";
import type { Loan } from "../../../loan/api";
import type { BillingSavingsPlanner } from "../../api";

/** Bills due within this many days are listed. */
const BILL_SOON_DAYS = 3;
/** Loans due back within this many days are listed (and every loan whose date has passed, until it's paid back). */
const LOAN_SOON_DAYS = 3;

type Item = {
    key: string;
    icon: keyof typeof Ionicons.glyphMap;
    tone: "accent" | "red" | "green" | "grey";
    title: string;
    value?: string;
    onPress: () => void;
};

type Props = {
    inHouse: boolean;
    paydaysToCheck: number;
    planner?: BillingSavingsPlanner;
    /** Scrolls the dashboard to its Balances card */
    onOpenBalances: () => void;
    /** Opens one loan's sheet */
    onOpenLoan: (id: string) => void;
    /** Scrolls the dashboard to its Loans card */
    onOpenLoans: () => void;
};

/** "Ben's loan is due back in 3 days" / "Pay Dana back by tomorrow" / "Paying Dana back was due on 28 Dec" */
function loanDueTitle(l: Loan, days: number) {
    const who = l.other.name.split(" ")[0] || l.other.name;
    if (l.role === "lender") {
        if (days < 0) return `${who}'s loan was due back on ${shortDate(l.dueDate)}`;
        if (days === 0) return `${who}'s loan is due back today`;
        if (days === 1) return `${who}'s loan is due back tomorrow`;
        return `${who}'s loan is due back in ${days} days`;
    }
    if (days < 0) return `Paying ${who} back was due on ${shortDate(l.dueDate)}`;
    if (days === 0) return `Pay ${who} back today`;
    if (days === 1) return `Pay ${who} back by tomorrow`;
    return `Pay ${who} back in ${days} days`;
}

function money(n: number) {
    const v = Number.isFinite(n) ? n : 0;
    return `$${v.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function daysFromToday(ymd: string) {
    const [y, m, d] = String(ymd).slice(0, 10).split("-").map(Number);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((new Date(y, (m || 1) - 1, d || 1).getTime() - today.getTime()) / 86400000);
}

function dueText(days: number) {
    if (days <= 0) return "due today";
    if (days === 1) return "due tomorrow";
    return `due in ${days} days`;
}

function timeLeft(days: number) {
    if (days <= 1) return "1 day left";
    if (days < 14) return `${days} days left`;
    return `${Math.round(days / 7)} weeks left`;
}

/** Everything that needs a tap now; the dashboard uses the count to hide the whole group. */
export function useAttentionItems({ inHouse, paydaysToCheck, planner, onOpenBalances, onOpenLoan, onOpenLoans }: Props): Item[] {
    const { user } = useAuth();
    const meId = (user as any)?._id;
    const { data: balances } = useDashboardBalances(inHouse);
    const balancesUpdating = useBalancesUpdating(inHouse);
    const { data: requests } = useSettlementRequests(inHouse && !!meId);
    const { data: goalsData } = useGoals();
    const { data: loans } = useLoans(!!meId);

    return useMemo(() => {
        const items: Item[] = [];

        if (inHouse) {
            const incoming = requests?.incoming ?? [];
            if (incoming.length === 1) {
                const r = incoming[0];
                items.push({ key: "paid-you", icon: "cash-outline", tone: "green", title: `${r.other.name.split(" ")[0]} says they paid you ${money(r.amount)}`, onPress: onOpenBalances });
            } else if (incoming.length > 1) {
                items.push({ key: "paid-you", icon: "cash-outline", tone: "green", title: `${incoming.length} payments to check`, onPress: onOpenBalances });
            }
            const owe = Number(balances?.totals?.youOwe ?? 0);
            if (owe >= 0.01) {
                items.push({ key: "you-owe", icon: "people-outline", tone: "accent", title: `You owe ${money(owe)} in the house`, value: balancesUpdating ? "Updating…" : undefined, onPress: onOpenBalances });
            }
        }

        // Loans due back soon, or past their date: with or without a house
        const due = [...(loans?.lent ?? []), ...(loans?.borrowed ?? [])]
            .filter((l) => isOpen(l) && l.leftCents > 0 && !!l.dueDate)
            .map((l) => ({ l, days: daysFromToday(l.dueDate!) }))
            .filter((x) => x.days <= LOAN_SOON_DAYS)
            .sort((a, b) => a.days - b.days);
        if (due.length === 1 || due.length === 2) {
            due.forEach(({ l, days }) =>
                items.push({ key: `loan-${l._id}`, icon: "swap-horizontal-outline", tone: days < 0 ? "red" : "accent", title: loanDueTitle(l, days), value: money(l.left), onPress: () => onOpenLoan(l._id) })
            );
        } else if (due.length > 2) {
            const late = due.some((x) => x.days < 0);
            items.push({ key: "loans", icon: "swap-horizontal-outline", tone: late ? "red" : "accent", title: `${due.length} loans due back soon or late`, onPress: onOpenLoans });
        }

        if (paydaysToCheck > 0) {
            items.push({
                key: "paydays",
                icon: "time-outline",
                tone: "accent",
                title: `${paydaysToCheck} ${paydaysToCheck === 1 ? "payday" : "paydays"} to check`,
                onPress: () => router.push({ pathname: "/income" }),
            });
        }

        const soon = (planner?.bills?.upcoming ?? [])
            .map((b) => ({ b, days: daysFromToday(b.date) }))
            .filter((x) => x.days >= 0 && x.days <= BILL_SOON_DAYS)
            .sort((a, b) => a.days - b.days);
        if (soon.length === 1 || soon.length === 2) {
            soon.forEach(({ b, days }, i) =>
                items.push({ key: `bill-${i}`, icon: "receipt-outline", tone: "accent", title: `${b.name} ${dueText(days)}`, value: money(b.amount), onPress: () => router.push("/billing" as any) })
            );
        } else if (soon.length > 2) {
            const total = soon.reduce((s, x) => s + x.b.amount, 0);
            items.push({ key: "bills", icon: "receipt-outline", tone: "accent", title: `${soon.length} bills due in the next few days`, value: money(total), onPress: () => router.push("/billing" as any) });
        }

        const goals = goalsData?.goals ?? [];
        const openGoals = () => router.push("/dashboard/goals" as any);
        const past = goals.filter((g) => g.state === "past");
        if (past.length === 1) items.push({ key: "goal-past", icon: "flag-outline", tone: "grey", title: `${past[0].name}'s date passed`, onPress: openGoals });
        else if (past.length > 1) items.push({ key: "goal-past", icon: "flag-outline", tone: "grey", title: `${past.length} goals' dates passed`, onPress: openGoals });
        const urgent = goals.filter((g) => g.state === "short" && g.daysLeft <= GOAL_URGENT_DAYS);
        if (urgent.length === 1) {
            const g = urgent[0];
            items.push({ key: "goal-short", icon: "flag-outline", tone: "red", title: `${g.name} is ${moneyShort(Math.ceil(g.gap))} short, ${timeLeft(g.daysLeft)}`, onPress: openGoals });
        } else if (urgent.length > 1) {
            items.push({ key: "goal-short", icon: "flag-outline", tone: "red", title: `${urgent.length} goals are short with little time left`, onPress: openGoals });
        }

        return items;
    }, [inHouse, requests?.incoming, balances?.totals?.youOwe, balancesUpdating, loans, paydaysToCheck, planner?.bills?.upcoming, goalsData?.goals, onOpenBalances, onOpenLoan, onOpenLoans]);
}

export function NeedsAttentionCard({ items }: { items: Item[] }) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useMemo(
        () => ({
            card: isDark ? "#1C1C1E" : "#FFFFFF",
            pressed: isDark ? "#2C2C2E" : "#F2F2F7",
            separator: isDark ? "rgba(84,84,88,0.55)" : "rgba(60,60,67,0.14)",
            text: isDark ? "#FFFFFF" : "#000000",
            muted: isDark ? "rgba(235,235,245,0.6)" : "rgba(60,60,67,0.6)",
            chevron: isDark ? "rgba(235,235,245,0.3)" : "rgba(60,60,67,0.3)",
            accent: isDark ? "#FF9F0A" : "#FF9500",
            red: isDark ? "#FF453A" : "#FF3B30",
            green: isDark ? "#30D158" : "#34C759",
            grey: isDark ? "#8E8E93" : "#8E8E93",
        }),
        [isDark]
    );

    if (!items.length) return null;

    return (
        <View style={[styles.card, { backgroundColor: T.card }]}>
            {items.map((it, i) => (
                <Pressable
                    key={it.key}
                    onPress={it.onPress}
                    style={({ pressed }) => [styles.row, pressed ? { backgroundColor: T.pressed } : null]}
                    accessibilityRole="button"
                    accessibilityLabel={it.value ? `${it.title}, ${it.value}` : it.title}
                >
                    {i > 0 ? <View style={[styles.sep, { backgroundColor: T.separator }]} /> : null}
                    <View style={[styles.icon, { backgroundColor: T[it.tone] }]}>
                        <Ionicons name={it.icon} size={16} color="#FFFFFF" />
                    </View>
                    <Text style={[typography.body, { color: T.text, flex: 1 }]} numberOfLines={2}>
                        {it.title}
                    </Text>
                    {it.value ? <Text style={[typography.subheadline, styles.num, { color: T.muted }]}>{it.value}</Text> : null}
                    <Ionicons name="chevron-forward" size={16} color={T.chevron} />
                </Pressable>
            ))}
        </View>
    );
}

const ICON = 30;
const styles = StyleSheet.create({
    card: { borderRadius: 16, overflow: "hidden" },
    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 11 },
    sep: { position: "absolute", top: 0, left: 16 + ICON + 12, right: 0, height: StyleSheet.hairlineWidth },
    icon: { width: ICON, height: ICON, borderRadius: 8, alignItems: "center", justifyContent: "center" },
    num: { fontVariant: ["tabular-nums"] },
});
