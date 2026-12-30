// src/modules/goals/GoalsCard.tsx
// "Your goals" on the Dashboard:
//   each goal (up to 3), the ones that need something first: icon, name, badge (On track / Tight / $900 short), bar
//   one line under them: what needs doing, or what to put aside from each pay
// No goals yet: an invitation to set one. Tapping opens the Goals page (a page in the Home tab).
import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@/src/components/Icon";
import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { accentAlpha, accentColor } from "../../theme/accent";
import { useGoals } from "./api";
import { isUpdating } from "./optimistic";
import { badgeText, byAttention, goalIcon, moneyShort, progressOf, shortDate, useStateColors, goalColors } from "./format";
import { router } from "expo-router";
import { useWaitingSaves } from "../../lib/offlineSaves";

const PREVIEW = 3;

type Props = {
    /** The section title above the card; hidden along with the card */
    header?: React.ReactNode;
    /** Wraps the card (the Dashboard's appear animation) */
    wrap?: (card: React.ReactElement) => React.ReactElement;
};

export function GoalsCard({ header = null, wrap = (c) => c }: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const colors = useStateColors(isDark);
    const T = {
        card: isDark ? "#1C1C1E" : "#FFFFFF",
        text: isDark ? "#FFFFFF" : "#000000",
        muted: isDark ? "rgba(235,235,245,0.6)" : "rgba(60,60,67,0.6)",
        faint: isDark ? "rgba(235,235,245,0.3)" : "rgba(60,60,67,0.3)",
        sep: isDark ? "rgba(84,84,88,0.6)" : "rgba(60,60,67,0.18)",
        track: isDark ? "rgba(118,118,128,0.3)" : "rgba(118,118,128,0.16)",
        iconBg: isDark ? "rgba(118,118,128,0.24)" : "rgba(118,118,128,0.12)",
        accent: accentColor(isDark),
        accentSoft: accentAlpha(isDark, isDark ? 0.2 : 0.14),
        pressed: isDark ? "#2C2C2E" : "#E5E5EA",
    };

    const q = useGoals();

    const goals = [...(q.data?.goals ?? [])].sort(byAttention);
    const unsent = useWaitingSaves("goal-save");
    const shown = goals.slice(0, PREVIEW);
    const more = goals.length - shown.length;

    // A short goal comes first: "spend up to $0 a week" would only confuse
    function footerText() {
        // A goal still saving: what needs doing isn't known until the server works it out
        // Added with no internet: it's sent when the internet's back
        if (unsent.count) return "Waiting for internet";
        if (goals.some(isUpdating)) return "Updating…";
        // A date passed: the person picks "more time" or "close" on the Goals page
        const past = goals.filter((g) => g.state === "past");
        if (past.length === 1) return `${past[0].name}'s date passed. Choose what to do with it.`;
        if (past.length > 1) return `${past.length} goals' dates passed. Choose what to do with them.`;
        const short = goals.filter((g) => g.state === "short");
        if (short.length === 1) return `${short[0].name} needs ${moneyShort(Math.ceil(short[0].gap))} more. See ways to close the gap.`;
        if (short.length > 1) return `${short.length} goals need more. See ways to close the gap.`;
        const ready = goals.filter((g) => g.state === "reached" && !g.notYet);
        if (ready.length === 1) return `${ready[0].name} is ready. Did you buy it?`;
        if (ready.length > 1) return `${ready.length} goals are ready. Did you buy them?`;
        const next = goals.find((g) => (g.state === "tight" || g.state === "on_track") && g.perPay);
        if (next?.perPay) return `Put aside ${moneyShort(Math.ceil(next.perPay - 0.005))} each pay for ${next.name}.`;
        if (more > 0) return `${more} more ${more === 1 ? "goal" : "goals"}`;
        return "See how each goal is going.";
    }

    // A server without goals yet (or offline with nothing loaded): show nothing rather than a card that can't save
    if (q.isError && !q.data) return null;

    // First load only; afterwards the last numbers stay up while they refresh
    if (q.isLoading && !q.data) {
        return (
            <>
                {header}
                {wrap(
                    <View style={[s.card, s.center, { backgroundColor: T.card }]}>
                        <ActivityIndicator color={T.muted} />
                    </View>
                )}
            </>
        );
    }

    return (
        <>
            {header}
            {wrap(goals.length === 0 ? (
                <Pressable
                    onPress={() => router.push("/dashboard/goals" as any)}
                    style={({ pressed }) => [s.card, s.empty, { backgroundColor: pressed ? T.pressed : T.card }]}
                    accessibilityRole="button"
                    accessibilityLabel="Set a savings goal"
                >
                    <View style={[s.icon, { backgroundColor: T.accentSoft }]}>
                        <Ionicons name="flag-outline" size={18} color={T.accent} />
                    </View>
                    <View style={{ flex: 1 }}>
                        <Text style={[typography.body, { color: T.text, fontWeight: "600" }]}>Save up for something</Text>
                        <Text style={[typography.footnote, { color: T.muted, marginTop: 2 }]}>
                            Set an amount and a date. We'll show if your pay, bills and spending get you there.
                        </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={T.faint} />
                </Pressable>
            ) : (
                <Pressable
                    onPress={() => router.push("/dashboard/goals" as any)}
                    style={({ pressed }) => [s.card, { backgroundColor: pressed ? T.pressed : T.card }]}
                    accessibilityRole="button"
                    accessibilityLabel="Open your goals"
                >
                    {shown.map((g, i) => {
                        // Still saving: no state yet, so "Updating…" in grey instead of a badge that could be wrong
                        const updating = isUpdating(g);
                        // Added with no internet: faded, and the badge says so
                        const waiting = !!g.clientId && unsent.tags.has(String(g.clientId));
                        const faded = waiting ? { opacity: 0.5 } : null;
                        const c = updating ? colors.past : goalColors(colors, g);
                        return (
                            <View key={g._id}>
                                {i > 0 ? <View style={[s.sep, { backgroundColor: T.sep }]} /> : null}
                                <View style={s.goalRow}>
                                    <View style={[s.icon, { backgroundColor: T.iconBg }, faded]}>
                                        <Ionicons name={goalIcon(g.icon)} size={17} color={T.muted} />
                                    </View>
                                    <View style={{ flex: 1, minWidth: 0 }}>
                                        <View style={s.titleRow}>
                                            <Text style={[typography.body, { color: T.text, fontWeight: "500", flexShrink: 1 }, faded]} numberOfLines={1}>
                                                {g.name}
                                            </Text>
                                            <View style={[s.badge, { backgroundColor: c.bg }]}>
                                                <Text style={[typography.caption1, { color: c.fg, fontWeight: "600" }]}>{waiting ? "Waiting for internet" : updating ? "Updating…" : badgeText(g)}</Text>
                                            </View>
                                        </View>
                                        <View style={[s.track, { backgroundColor: T.track }]}>
                                            <View style={[s.fill, { width: `${progressOf(g) * 100}%`, backgroundColor: c.bar }]} />
                                        </View>
                                        <Text style={[typography.caption1, { color: T.muted, marginTop: 4 }]} numberOfLines={1}>
                                            {moneyShort(Math.floor(g.saved))} of {moneyShort(g.target)} · by {shortDate(g.deadline)}
                                        </Text>
                                    </View>
                                </View>
                            </View>
                        );
                    })}

                    <View style={[s.sep, { backgroundColor: T.sep, marginLeft: 0 }]} />
                    <View style={s.footer}>
                        <Text style={[typography.footnote, { color: T.muted, flex: 1 }]} numberOfLines={2}>
                            {footerText()}
                        </Text>
                        <Text style={[typography.footnote, { color: T.accent }]}>{more > 0 ? `All ${goals.length}` : "Open"}</Text>
                        <Ionicons name="chevron-forward" size={14} color={T.accent} />
                    </View>
                </Pressable>
            ))}
        </>
    );
}

const ICON = 34;

const s = StyleSheet.create({
    card: { borderRadius: 16, paddingHorizontal: 16, overflow: "hidden" },
    center: { paddingVertical: 28, alignItems: "center" },
    empty: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14 },
    goalRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
    titleRow: { flexDirection: "row", alignItems: "center", gap: 8, justifyContent: "space-between" },
    icon: { width: ICON, height: ICON, borderRadius: 9, alignItems: "center", justifyContent: "center" },
    badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
    track: { height: 6, borderRadius: 3, marginTop: 8, overflow: "hidden" },
    fill: { height: "100%", borderRadius: 3 },
    sep: { height: StyleSheet.hairlineWidth, marginLeft: ICON + 12 },
    footer: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 12 },
});
