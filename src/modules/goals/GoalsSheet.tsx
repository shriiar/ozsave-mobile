// src/modules/goals/GoalsSheet.tsx
// "Your goals", opened from the Dashboard card. One card per goal, soonest first:
//   icon · name · "$2,000 by 1 Mar" · badge
//   where it's heading ("You'll have $2,000 by 12 Feb, 2 weeks early.")
//   progress bar · "$900 set aside of $2,000"
//   what to do: the weekly spending that keeps it on course, or (when short) the flexible spending
//   that could close the gap and what's still to find — never "earn more"
//   [Update savings]  [Edit]
import React, { useState } from "react";
import { ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { useTokens, type Tokens } from "../cost/AddCostModal";
import { SheetHeader } from "../income/AddIncomeModal";
import { useGoals, type Goal, type GoalsResponse } from "./api";
import { badgeText, categoryLabel, goalHeadline, goalIcon, moneyShort, progressOf, shortDate, useStateColors, type GoalColors } from "./format";
import GoalModal from "./GoalModal";
import SavingsModal from "./SavingsModal";

type Props = { open: boolean; onClose: () => void };

export default function GoalsSheet({ open, onClose }: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const colors = useStateColors(isDark);
    const q = useGoals();
    const goals = q.data?.goals ?? [];
    const summary = q.data?.summary ?? null;

    // undefined = closed, null = new goal
    const [editing, setEditing] = useState<Goal | null | undefined>(undefined);
    const [saving, setSaving] = useState<Goal | null>(null);

    return (
        <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
            <View style={{ flex: 1, backgroundColor: T.page }}>
                <SheetHeader title="Your goals" onClose={onClose} onSave={() => setEditing(null)} saveLabel="New" saving={false} isDark={isDark} T={T} />
                <ScrollView
                    contentContainerStyle={s.body}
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

                    {summary?.confidence === "low" && goals.length ? (
                        <View style={[s.note, { backgroundColor: T.warnBg }]}>
                            <Ionicons name="information-circle-outline" size={18} color={T.warnText} />
                            <Text style={[typography.footnote, { color: T.warnText, flex: 1 }]}>
                                These are rough for now. They get better as you add a couple of weeks of costs and income.
                            </Text>
                        </View>
                    ) : null}

                    {goals.map((g) => (
                        <GoalDetail
                            key={g._id}
                            goal={g}
                            summary={summary}
                            c={colors[g.state]}
                            T={T}
                            isDark={isDark}
                            onEdit={() => setEditing(g)}
                            onSavings={() => setSaving(g)}
                        />
                    ))}

                    {goals.length ? (
                        <Text style={[typography.footnote, s.foot, { color: T.muted }]}>
                            Worked out from your pay, your share of bills due before each date, and what you usually spend (the last 3
                            months). What's set aside goes up by what you have left each week until you update it yourself. Goals due
                            sooner come first.
                        </Text>
                    ) : null}
                </ScrollView>
            </View>

            <GoalModal open={editing !== undefined} goal={editing ?? null} onClose={() => setEditing(undefined)} />
            <SavingsModal goal={saving} onClose={() => setSaving(null)} />
        </Modal>
    );
}

function GoalDetail({
    goal: g,
    summary,
    c,
    T,
    isDark,
    onEdit,
    onSavings,
}: {
    goal: Goal;
    summary: GoalsResponse["summary"];
    c: GoalColors;
    T: Tokens;
    isDark: boolean;
    onEdit: () => void;
    onSavings: () => void;
}) {
    const softBtn = isDark ? "rgba(255,255,255,0.10)" : "rgba(118,118,128,0.12)";
    const open = g.state !== "reached" && g.state !== "past";
    const usual = summary?.usualWeeklySpend ?? 0;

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
                {moneyShort(g.saved)} set aside of {moneyShort(g.target)}
                {g.savedEstimated > 0 ? ` · ${moneyShort(g.savedEstimated)} of it estimated since ${shortDate(g.checkpoint)}` : ""}
            </Text>

            {open && g.state !== "short" ? (
                <View style={[s.block, { borderTopColor: T.separator }]}>
                    <Text style={[typography.footnote, { color: T.muted }]}>To stay on track</Text>
                    <Text style={[s.big, { color: T.text }]}>
                        {moneyShort(Math.round(g.weeklyAllowance))}
                        <Text style={[typography.footnote, { color: T.muted, fontWeight: "400" }]}> a week to spend</Text>
                    </Text>
                    {usual > 0 ? (
                        <Text style={[typography.footnote, { color: T.muted, marginTop: 2 }]}>Usually you spend {moneyShort(Math.round(usual))} a week, not counting bills.</Text>
                    ) : null}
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
                        <Text style={[typography.footnote, { color: T.muted, marginTop: 6 }]}>Or keep going as you are and get there by {shortDate(g.reachDate)}.</Text>
                    ) : null}
                </View>
            ) : null}

            <View style={s.actions}>
                <Pressable onPress={onSavings} style={({ pressed }) => [s.action, { backgroundColor: T.accentSoft, opacity: pressed ? 0.7 : 1 }]} accessibilityRole="button">
                    <Ionicons name="add-circle-outline" size={17} color={T.accent} />
                    <Text style={[typography.subheadlineEmphasized, { color: T.accent }]}>Update savings</Text>
                </Pressable>
                <Pressable onPress={onEdit} style={({ pressed }) => [s.action, { backgroundColor: softBtn, opacity: pressed ? 0.7 : 1 }]} accessibilityRole="button">
                    <Ionicons name="create-outline" size={17} color={T.text} />
                    <Text style={[typography.subheadlineEmphasized, { color: T.text }]}>Edit</Text>
                </Pressable>
            </View>
        </View>
    );
}

const s = StyleSheet.create({
    body: { paddingHorizontal: 16, paddingBottom: 40, gap: 12, paddingTop: 4 },
    card: { borderRadius: 16, padding: 16 },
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
    note: { flexDirection: "row", gap: 8, alignItems: "flex-start", borderRadius: 12, padding: 12 },
    emptyWrap: { alignItems: "center", paddingHorizontal: 24, paddingTop: 60 },
    emptyBtn: { marginTop: 18, paddingHorizontal: 20, height: 40, borderRadius: 20, justifyContent: "center" },
    foot: { paddingHorizontal: 8, marginTop: 4 },
});
