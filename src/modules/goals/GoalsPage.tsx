// src/modules/goals/GoalsPage.tsx
// Goals: a page in the Home tab (opened from the Dashboard's "Your goals" card), with "‹ Dashboard" to go
// back and the tab bar still underneath. Sheets open on top of it for adding, editing and "Update what I have".
//
//   [unconfirmed pay]  "Your $900 pay from Fri 12 Dec isn't confirmed yet", while it still counts as coming
//   one card per goal, soonest first:
//     icon · name · "$2,000 by 1 Mar" · badge
//     where it's heading ("You'll have $2,000 by 12 Feb, 2 weeks early.")
//     progress bar · "$900 of $2,000 so far"
//     to stay on track: spending a week that keeps it on course
//     or, when short: the flexible spending that could close the gap and what's still to find (never "earn more")
//     [Update what I have]  [Edit]
//   how it's worked out, with your spending pattern (typical week, fortnight, month)
import React, { useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { GlassView } from "../../components/Glass";
import { SubpageHeader } from "../profile/ProfileUI";
import { useTokens, type Tokens } from "../cost/AddCostModal";
import { useGoals, type Goal, type GoalsResponse, type UnconfirmedIncome } from "./api";
import { badgeText, categoryLabel, goalHeadline, goalIcon, moneyShort, progressOf, shortDate, useStateColors, type GoalColors } from "./format";
import GoalModal from "./GoalModal";
import UpdateHaveModal from "./UpdateHaveModal";

export default function GoalsPage() {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const insets = useSafeAreaInsets();
    const colors = useStateColors(isDark);
    const q = useGoals();
    const goals = q.data?.goals ?? [];
    const summary = q.data?.summary ?? null;
    const waiting = (summary?.unconfirmedIncome ?? []).filter((u) => u.counted);

    // undefined = closed, null = new goal
    const [editing, setEditing] = useState<Goal | null | undefined>(undefined);
    const [updating, setUpdating] = useState<Goal | null>(null);

    const page = isDark ? "#0a0a0a" : "#F6F7FB";

    return (
        <View style={{ flex: 1, backgroundColor: page }}>
            <SubpageHeader
                title="Goals"
                backLabel="Dashboard"
                isDark={isDark}
                right={
                    <Pressable onPress={() => setEditing(null)} hitSlop={8} accessibilityRole="button" accessibilityLabel="New goal">
                        <GlassView isInteractive colorScheme={isDark ? "dark" : "light"} style={s.plus}>
                            <Ionicons name="add" size={24} color={T.accent} />
                        </GlassView>
                    </Pressable>
                }
            />
            <ScrollView
                contentContainerStyle={[s.body, { paddingBottom: insets.bottom + 110 }]}
                refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => q.refetch()} tintColor={T.muted} />}
            >
                {q.isLoading && !q.data ? <ActivityIndicator style={{ marginTop: 40 }} color={T.muted} /> : null}

                {!q.isLoading && goals.length === 0 ? (
                    <View style={s.emptyWrap}>
                        <Ionicons name="flag-outline" size={34} color={T.muted} />
                        <Text style={[typography.headline, { color: T.text, marginTop: 10 }]}>Save up for something</Text>
                        <Text style={[typography.subheadline, { color: T.muted, textAlign: "center", marginTop: 6 }]}>
                            A laptop, a trip, next term's fees. Set an amount and a date, and we'll show if you'll get there.
                        </Text>
                        <Pressable onPress={() => setEditing(null)} style={({ pressed }) => [s.emptyBtn, { backgroundColor: T.accentSoft, opacity: pressed ? 0.7 : 1 }]}>
                            <Text style={[typography.subheadlineEmphasized, { color: T.accent }]}>Set a goal</Text>
                        </Pressable>
                    </View>
                ) : null}

                {goals.length && waiting.length ? <UnconfirmedNote items={waiting} T={T} /> : null}

                {summary?.confidence === "low" && goals.length ? (
                    <View style={[s.note, { backgroundColor: T.warnBg }]}>
                        <Ionicons name="information-circle-outline" size={18} color={T.warnText} />
                        <Text style={[typography.footnote, { color: T.warnText, flex: 1 }]}>
                            These are rough for now. They get better once you've added a couple of weeks of costs.
                        </Text>
                    </View>
                ) : null}

                {goals.map((g) => (
                    <GoalDetail
                        key={g._id}
                        goal={g}
                        c={colors[g.state]}
                        T={T}
                        isDark={isDark}
                        onEdit={() => setEditing(g)}
                        onUpdate={() => setUpdating(g)}
                    />
                ))}

                {goals.length ? <HowItWorks summary={summary} T={T} /> : null}
            </ScrollView>

            <GoalModal open={editing !== undefined} goal={editing ?? null} onClose={() => setEditing(undefined)} />
            <UpdateHaveModal goal={updating} onClose={() => setUpdating(null)} />
        </View>
    );
}

/** A payday that's passed without being confirmed: counted as coming for 7 days, so say so */
function UnconfirmedNote({ items, T }: { items: UnconfirmedIncome[]; T: Tokens }) {
    const one = items.length === 1 ? items[0] : null;
    return (
        <Pressable
            onPress={() => router.navigate("/income" as any)}
            style={({ pressed }) => [s.card, s.unconfirmed, { backgroundColor: T.card, opacity: pressed ? 0.7 : 1 }]}
            accessibilityRole="button"
        >
            <Ionicons name="time-outline" size={20} color={T.accent} />
            <View style={{ flex: 1 }}>
                <Text style={[typography.subheadlineEmphasized, { color: T.text }]}>
                    {one
                        ? one.name
                            ? `${one.name}, ${moneyShort(one.amount)} on ${shortDate(one.date)}, isn't confirmed yet`
                            : `Your ${moneyShort(one.amount)} pay from ${shortDate(one.date)} isn't confirmed yet`
                        : `${items.length} paydays aren't confirmed yet`}
                </Text>
                <Text style={[typography.footnote, { color: T.muted, marginTop: 2 }]}>
                    {one ? "It's" : "They're"} counted as coming for now. Confirm on the Income tab once the money's in your bank.
                </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={T.muted} />
        </Pressable>
    );
}

function GoalDetail({
    goal: g,
    c,
    T,
    isDark,
    onEdit,
    onUpdate,
}: {
    goal: Goal;
    c: GoalColors;
    T: Tokens;
    isDark: boolean;
    onEdit: () => void;
    onUpdate: () => void;
}) {
    const softBtn = isDark ? "rgba(255,255,255,0.10)" : "rgba(118,118,128,0.12)";
    const open = g.state !== "reached" && g.state !== "past";

    return (
        <View style={[s.card, { backgroundColor: T.card }]}>
            <View style={s.head}>
                <View style={[s.icon, { backgroundColor: softBtn }]}>
                    <Ionicons name={goalIcon(g.icon)} size={19} color={T.muted} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[typography.headline, { color: T.text }]} numberOfLines={1}>
                        {g.name}
                    </Text>
                    <Text style={[typography.footnote, { color: T.muted, marginTop: 1 }]}>
                        {moneyShort(g.target)} by {shortDate(g.deadline)}
                    </Text>
                </View>
                <View style={[s.badge, { backgroundColor: c.bg }]}>
                    <Text style={[typography.caption1, { color: c.fg, fontWeight: "600" }]}>{badgeText(g)}</Text>
                </View>
            </View>

            <Text style={[typography.subheadline, { color: T.text, marginTop: 12 }]}>{goalHeadline(g)}</Text>

            <View style={[s.track, { backgroundColor: softBtn }]}>
                <View style={[s.fill, { width: `${progressOf(g) * 100}%`, backgroundColor: c.bar }]} />
            </View>
            <Text style={[typography.footnote, { color: T.muted, marginTop: 6 }]}>
                {moneyShort(g.saved)} of {moneyShort(g.target)} so far
            </Text>

            {open && g.state !== "short" ? (
                <View style={[s.block, { borderTopColor: T.separator }]}>
                    <Text style={[typography.footnote, { color: T.muted }]}>To stay on track</Text>
                    <Text style={[s.big, { color: T.text }]}>
                        {moneyShort(Math.round(g.weeklyAllowance))}
                        <Text style={[typography.footnote, { color: T.muted, fontWeight: "400" }]}> a week to spend</Text>
                    </Text>
                </View>
            ) : null}

            {g.state === "short" ? (
                <View style={[s.block, { borderTopColor: T.separator }]}>
                    <Text style={[typography.footnote, { color: T.muted, marginBottom: 4 }]}>Ways to close the gap</Text>
                    {g.ways.map((w) => (
                        <View key={w.category} style={s.wayRow}>
                            <Text style={[typography.subheadline, { color: T.text, flex: 1 }]}>
                                Halve {categoryLabel(w.category).toLowerCase()}
                                <Text style={{ color: T.muted }}> (now {moneyShort(Math.round(w.weekly))} a week)</Text>
                            </Text>
                            <Text style={[typography.subheadline, { color: isDark ? "#30D158" : "#248A3D", fontVariant: ["tabular-nums"] }]}>
                                +{moneyShort(Math.round(w.saves))}
                            </Text>
                        </View>
                    ))}
                    {g.ways.length === 0 ? (
                        <Text style={[typography.subheadline, { color: T.muted }]}>No flexible spending to cut back on.</Text>
                    ) : null}
                    {g.stillToFind > 0 ? (
                        <View style={[s.wayRow, s.stillRow, { borderTopColor: T.separator }]}>
                            <Text style={[typography.subheadline, { color: T.muted, flex: 1 }]}>Still to find</Text>
                            <Text style={[typography.subheadline, { color: T.text, fontWeight: "600", fontVariant: ["tabular-nums"] }]}>
                                {moneyShort(Math.round(g.stillToFind))}
                            </Text>
                        </View>
                    ) : null}
                    {g.reachDate ? (
                        <Text style={[typography.footnote, { color: T.muted, marginTop: 6 }]}>
                            Or keep going as you are and get there by {shortDate(g.reachDate)}.
                        </Text>
                    ) : null}
                </View>
            ) : null}

            <View style={s.actions}>
                <Pressable onPress={onUpdate} style={({ pressed }) => [s.action, { backgroundColor: T.accentSoft, opacity: pressed ? 0.7 : 1 }]} accessibilityRole="button">
                    <Ionicons name="wallet-outline" size={17} color={T.accent} />
                    <Text style={[typography.subheadlineEmphasized, { color: T.accent }]}>Update what I have</Text>
                </Pressable>
                <Pressable onPress={onEdit} style={({ pressed }) => [s.action, s.editAction, { backgroundColor: softBtn, opacity: pressed ? 0.7 : 1 }]} accessibilityRole="button">
                    <Ionicons name="create-outline" size={17} color={T.text} />
                    <Text style={[typography.subheadlineEmphasized, { color: T.text }]}>Edit</Text>
                </Pressable>
            </View>
        </View>
    );
}

/** How the numbers are worked out, with the spending pattern they use */
function HowItWorks({ summary, T }: { summary: GoalsResponse["summary"]; T: Tokens }) {
    const sp = summary?.spending;
    return (
        <View style={s.foot}>
            {sp && sp.weekly > 0 ? (
                <Text style={[typography.footnote, { color: T.muted, marginBottom: 6 }]}>
                    You usually spend {moneyShort(Math.round(sp.weekly))} a week, {moneyShort(Math.round(sp.fortnightly))} a fortnight
                    or {moneyShort(Math.round(sp.monthly))} a month, not counting bills.
                </Text>
            ) : null}
            <Text style={[typography.footnote, { color: T.muted }]}>
                Worked out from your pays, your share of bills due before each date, and what you usually spend (a typical week
                from the last 12). "So far" goes up with income you confirm and down with bills and costs. Goals due sooner come
                first.
            </Text>
        </View>
    );
}

const s = StyleSheet.create({
    body: { paddingHorizontal: 16, gap: 12, paddingTop: 8 },
    plus: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", overflow: "hidden" },
    card: { borderRadius: 16, padding: 16 },
    unconfirmed: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14 },
    head: { flexDirection: "row", alignItems: "center", gap: 12 },
    icon: { width: 38, height: 38, borderRadius: 10, alignItems: "center", justifyContent: "center" },
    badge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 10 },
    track: { height: 8, borderRadius: 4, marginTop: 12, overflow: "hidden" },
    fill: { height: "100%", borderRadius: 4 },
    block: { marginTop: 14, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
    big: { fontSize: 22, lineHeight: 28, fontWeight: "700", fontVariant: ["tabular-nums"], marginTop: 2 },
    wayRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 5 },
    stillRow: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: 4, paddingTop: 9 },
    actions: { flexDirection: "row", gap: 10, marginTop: 16 },
    action: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 40, borderRadius: 12 },
    editAction: { flex: 0, paddingHorizontal: 18 },
    note: { flexDirection: "row", gap: 8, alignItems: "flex-start", borderRadius: 12, padding: 12 },
    emptyWrap: { alignItems: "center", paddingHorizontal: 24, paddingTop: 60 },
    emptyBtn: { marginTop: 18, paddingHorizontal: 20, height: 40, borderRadius: 20, justifyContent: "center" },
    foot: { paddingHorizontal: 8, marginTop: 4 },
});
