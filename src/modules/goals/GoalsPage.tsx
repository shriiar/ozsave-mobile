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
//     date passed, not made it: "What do you want to do?"  [Give me more time]  [Close this goal]
//     made it: [Close this goal]  [Edit]   (closing asks: "I spent it" or "I still have it")
//   How your goals fill up: pay in → bills and usual spending out → what's left to goals, soonest first
//   Finished goals: closed ones, latest first (tap to remove from the list)
import React, { useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { LargeTitleHeader, backHeaderHeightEstimate, useSafeTop } from "../../components/LargeTitleHeader";
import { usePullRefresh } from "../../hooks/usePullRefresh";
import { useRemountOnThemeRefocus } from "../../hooks/useRemountOnThemeRefocus";
import { useTokens, type Tokens } from "../cost/AddCostModal";
import { useCloseGoal, useDeleteGoal, useEditGoal, useGoals, type FinishedGoal, type Goal, type GoalsResponse, type UnconfirmedIncome } from "./api";
import { badgeText, categoryLabel, goalHeadline, goalIcon, moneyShort, progressOf, shortDate, useStateColors, type GoalColors } from "./format";
import GoalModal from "./GoalModal";
import UpdateHaveModal from "./UpdateHaveModal";
import MoreTimeModal from "./MoreTimeModal";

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
    const [moreTimeFor, setMoreTimeFor] = useState<Goal | null>(null);
    const finished = q.data?.finished ?? [];
    const closeGoal = useCloseGoal();
    const deleteGoal = useDeleteGoal();
    const editGoal = useEditGoal();
    const usualWeekly = summary?.spending?.weekly ?? summary?.usualWeeklySpend ?? 0;
    const fail = (title: string) => (err: any) => Alert.alert(title, err?.response?.data?.message || err?.message || "Try again.");

    /** "Close this goal": asks what happened to the money (it changes the other goals) */
    function askClose(g: Goal) {
        const close = (kept: boolean) => closeGoal.mutate({ id: g._id, kept }, { onError: fail("Couldn't close it") });
        if (g.saved <= 0) {
            Alert.alert(`Close ${g.name}?`, "It moves to Finished goals.", [
                { text: "Cancel", style: "cancel" },
                { text: "Close goal", onPress: () => close(false) },
            ]);
            return;
        }
        const others = goals.some((o) => o._id !== g._id && o.daysLeft >= 0 && o.state !== "reached");
        Alert.alert(
            `Close ${g.name}?`,
            `What happened to the ${moneyShort(g.saved)}?` + (others ? "\n\nIf you still have it, it goes towards your other goals." : ""),
            [
                { text: "I spent it", onPress: () => close(false) },
                { text: "I still have it", onPress: () => close(true) },
                { text: "Cancel", style: "cancel" },
            ],
        );
    }

    /** Short goal, one tap: give it until the day it gets there */
    function askMoveDate(g: Goal) {
        if (!g.reachDate) return;
        const day = g.reachDate;
        Alert.alert(`Move ${g.name} to ${shortDate(day)}?`, `You'll have the full ${moneyShort(g.target)} by then.`, [
            { text: "Cancel", style: "cancel" },
            { text: "Move date", onPress: () => editGoal.mutate({ id: g._id, payload: { deadline: day } }, { onError: fail("Couldn't move it") }) },
        ]);
    }

    /** Short goal, one tap: aim for what it'll have by its date */
    function askLower(g: Goal) {
        const target = Math.floor(g.projected);
        Alert.alert(`Change ${g.name} to ${moneyShort(target)}?`, `That's what you'll have by ${shortDate(g.deadline)}.`, [
            { text: "Cancel", style: "cancel" },
            { text: "Change amount", onPress: () => editGoal.mutate({ id: g._id, payload: { target } }, { onError: fail("Couldn't change it") }) },
        ]);
    }

    function askRemove(f: FinishedGoal) {
        Alert.alert(`Remove ${f.name}?`, "It comes off your Finished goals. Nothing else changes.", [
            { text: "Cancel", style: "cancel" },
            { text: "Remove", style: "destructive", onPress: () => deleteGoal.mutate(f._id, { onError: fail("Couldn't remove it") }) },
        ]);
    }

    const page = isDark ? "#0a0a0a" : "#F6F7FB";

    // The glass header floats over the page, like on the tabs. Starts at its real size, so nothing jumps.
    const safeTop = useSafeTop();
    const [headerHeight, setHeaderHeight] = useState(() => backHeaderHeightEstimate(safeTop));
    const topInset = headerHeight + 8;
    const remountKey = useRemountOnThemeRefocus();

    // The spinner shows only while you pull; background refreshes update quietly
    const scrollRef = useRef<ScrollView>(null);
    const listRef = useRef({
        scrollToOffset: ({ offset, animated }: { offset: number; animated?: boolean }) =>
            scrollRef.current?.scrollTo({ y: offset, animated }),
    });
    const { pulling, onRefresh, onScroll, onDragStart, onDragEnd, onRest } = usePullRefresh(listRef, () => q.refetch());

    return (
        <View key={remountKey} style={{ flex: 1, backgroundColor: page }}>
            <LargeTitleHeader
                title="Goals"
                backLabel="Dashboard"
                onBack={() => router.back()}
                isDark={isDark}
                onHeight={setHeaderHeight}
                actions={[{ icon: "add", label: "New goal", primary: true, onPress: () => setEditing(null) }]}
            />
            <ScrollView
                ref={scrollRef}
                // The header floats over the page and we pad for it
                contentInsetAdjustmentBehavior="never"
                automaticallyAdjustContentInsets={false}
                showsVerticalScrollIndicator={false}
                alwaysBounceVertical
                scrollEventThrottle={16}
                onScroll={onScroll}
                onScrollBeginDrag={onDragStart}
                onScrollEndDrag={onDragEnd}
                onMomentumScrollEnd={onRest}
                contentContainerStyle={[s.body, { paddingTop: topInset, paddingBottom: insets.bottom + 110 }]}
                refreshControl={<RefreshControl refreshing={pulling} onRefresh={onRefresh} tintColor={T.muted} progressViewOffset={topInset} />}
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
                        onMoreTime={() => setMoreTimeFor(g)}
                        onClose={() => askClose(g)}
                        onMoveDate={() => askMoveDate(g)}
                        onLower={() => askLower(g)}
                        usualWeekly={usualWeekly}
                    />
                ))}

                {goals.length ? <MoneyFlow summary={summary} T={T} isDark={isDark} /> : null}

                {finished.length ? <Finished items={finished} onPress={askRemove} T={T} isDark={isDark} /> : null}
            </ScrollView>

            <GoalModal open={editing !== undefined} goal={editing ?? null} onClose={() => setEditing(undefined)} />
            <UpdateHaveModal goal={updating} onClose={() => setUpdating(null)} />
            <MoreTimeModal goal={moreTimeFor} onClose={() => setMoreTimeFor(null)} />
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
    onMoreTime,
    onClose,
    onMoveDate,
    onLower,
    usualWeekly,
}: {
    goal: Goal;
    c: GoalColors;
    T: Tokens;
    isDark: boolean;
    onEdit: () => void;
    onUpdate: () => void;
    onMoreTime: () => void;
    onClose: () => void;
    onMoveDate: () => void;
    onLower: () => void;
    /** Their typical week's spending, to show next to the weekly limit */
    usualWeekly: number;
}) {
    const softBtn = isDark ? "rgba(255,255,255,0.10)" : "rgba(118,118,128,0.12)";
    const open = g.state !== "reached" && g.state !== "past";
    const headline = goalHeadline(g);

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

            <Text style={[typography.subheadline, { color: T.muted, marginTop: 12 }]}>
                <Text style={{ color: T.text, fontWeight: "600" }}>{headline.key}</Text>
                {headline.rest}
            </Text>

            <View style={[s.track, { backgroundColor: softBtn }]}>
                <View style={[s.fill, { width: `${progressOf(g) * 100}%`, backgroundColor: c.bar }]} />
            </View>
            {open ? (
                <Text style={[typography.footnote, { color: T.muted, marginTop: 6 }]}>
                    {moneyShort(g.saved)} of {moneyShort(g.target)} so far
                </Text>
            ) : null}

            {open && g.state !== "short" ? (
                <View style={[s.block, { borderTopColor: T.separator }]}>
                    <Text style={[typography.footnote, { color: T.muted }]}>To stay on track, keep your spending under</Text>
                    <Text style={[s.big, { color: T.text }]}>
                        {moneyShort(Math.round(g.weeklyAllowance))}
                        <Text style={[typography.footnote, { color: T.muted, fontWeight: "400" }]}> a week</Text>
                    </Text>
                    {usualWeekly > 0 ? (
                        <Text style={[typography.footnote, { color: T.muted, marginTop: 2 }]}>
                            You usually spend {moneyShort(Math.round(usualWeekly))} a week, not counting bills.
                        </Text>
                    ) : null}
                </View>
            ) : null}

            {g.state === "short" ? (
                <View style={[s.block, { borderTopColor: T.separator }]}>
                    <Text style={[typography.footnote, { color: T.muted, marginBottom: 4 }]}>Ways to close the gap</Text>
                    {g.ways.map((w) => (
                        <View key={w.category} style={s.wayRow}>
                            {/* Spending half as much on it: in dollars, so there's nothing to work out */}
                            <View style={{ flex: 1, minWidth: 0 }}>
                                <Text style={[typography.subheadline, { color: T.text }]}>{categoryLabel(w.category)}</Text>
                                <Text style={[typography.footnote, { color: T.muted, marginTop: 1 }]}>
                                    Spend {moneyShort(Math.round(w.weekly / 2))} a week instead of {moneyShort(Math.round(w.weekly))}
                                </Text>
                            </View>
                            <Text style={[typography.subheadline, { color: isDark ? "#30D158" : "#248A3D", fontVariant: ["tabular-nums"] }]}>
                                +{moneyShort(Math.round(w.saves))}
                            </Text>
                        </View>
                    ))}
                    {g.ways.length > 0 && g.stillToFind > 0 ? (
                        <View style={[s.wayRow, s.stillRow, { borderTopColor: T.separator }]}>
                            <Text style={[typography.subheadline, { color: T.muted, flex: 1 }]}>Still to find</Text>
                            <Text style={[typography.subheadline, { color: T.text, fontWeight: "600", fontVariant: ["tabular-nums"] }]}>
                                {moneyShort(Math.round(g.stillToFind))}
                            </Text>
                        </View>
                    ) : null}
                    {g.reachDate ? (
                        <FixRow
                            icon="calendar-outline"
                            title={`Move the date to ${shortDate(g.reachDate)}`}
                            detail={`You'll have the full ${moneyShort(g.target)} by then`}
                            onPress={onMoveDate}
                            T={T}
                        />
                    ) : null}
                    {Math.floor(g.projected) > g.saved ? (
                        <FixRow
                            icon="flag-outline"
                            title={`Change it to ${moneyShort(Math.floor(g.projected))}`}
                            detail={`What you'll have by ${shortDate(g.deadline)}`}
                            onPress={onLower}
                            T={T}
                        />
                    ) : null}
                </View>
            ) : null}

            {g.state === "past" ? (
                <Text style={[typography.subheadline, { color: T.text, marginTop: 14 }]}>What do you want to do?</Text>
            ) : null}

            <View style={s.actions}>
                {open ? (
                    <ActionButton icon="wallet-outline" label="Update what I have" onPress={onUpdate} main T={T} soft={softBtn} />
                ) : g.state === "past" ? (
                    <>
                        <ActionButton icon="calendar-outline" label="Give me more time" onPress={onMoreTime} main T={T} soft={softBtn} />
                        <ActionButton icon="checkmark-done-outline" label="Close this goal" onPress={onClose} T={T} soft={softBtn} />
                    </>
                ) : (
                    <ActionButton icon="checkmark-done-outline" label="Close this goal" onPress={onClose} main T={T} soft={softBtn} />
                )}
                {g.state !== "past" ? <ActionButton icon="create-outline" label="Edit" onPress={onEdit} narrow T={T} soft={softBtn} /> : null}
            </View>
        </View>
    );
}

/** A one-tap fix on a short goal ("Move the date to 26 Jan") */
function FixRow({ icon, title, detail, onPress, T }: { icon: keyof typeof Ionicons.glyphMap; title: string; detail: string; onPress: () => void; T: Tokens }) {
    return (
        <Pressable onPress={onPress} style={({ pressed }) => [s.fixRow, { opacity: pressed ? 0.6 : 1 }]} accessibilityRole="button">
            <View style={[s.fixIcon, { backgroundColor: T.accentSoft }]}>
                <Ionicons name={icon} size={16} color={T.accent} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[typography.subheadlineEmphasized, { color: T.accent }]} numberOfLines={1}>
                    {title}
                </Text>
                <Text style={[typography.footnote, { color: T.muted, marginTop: 1 }]} numberOfLines={1}>
                    {detail}
                </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={T.muted} />
        </Pressable>
    );
}

function ActionButton({
    icon,
    label,
    onPress,
    main,
    narrow,
    T,
    soft,
}: {
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    onPress: () => void;
    main?: boolean;
    narrow?: boolean;
    T: Tokens;
    soft: string;
}) {
    const color = main ? T.accent : T.text;
    return (
        <Pressable
            onPress={onPress}
            style={({ pressed }) => [s.action, narrow && s.editAction, { backgroundColor: main ? T.accentSoft : soft, opacity: pressed ? 0.7 : 1 }]}
            accessibilityRole="button"
        >
            <Ionicons name={icon} size={17} color={color} />
            <Text style={[typography.subheadlineEmphasized, { color }]} numberOfLines={1}>
                {label}
            </Text>
        </Pressable>
    );
}

/** Closed goals, latest first. Tapping one offers to take it off the list */
function Finished({ items, onPress, T, isDark }: { items: FinishedGoal[]; onPress: (f: FinishedGoal) => void; T: Tokens; isDark: boolean }) {
    const colors = useStateColors(isDark);
    const softBtn = isDark ? "rgba(255,255,255,0.10)" : "rgba(118,118,128,0.12)";
    return (
        <View style={{ marginTop: 12 }}>
            <Text style={[typography.footnote, s.finishedTitle, { color: T.muted }]}>FINISHED GOALS</Text>
            <View style={[s.finishedCard, { backgroundColor: T.card }]}>
                {items.map((f, i) => {
                    const c = f.reached ? colors.reached : colors.past;
                    return (
                        <Pressable
                            key={f._id}
                            onPress={() => onPress(f)}
                            style={({ pressed }) => [s.finishedRow, { opacity: pressed ? 0.6 : 1 }]}
                            accessibilityRole="button"
                            accessibilityHint="Remove it from Finished goals"
                        >
                            {i > 0 ? <View style={[s.finishedSep, { backgroundColor: T.separator }]} /> : null}
                            <View style={[s.finishedIcon, { backgroundColor: softBtn }]}>
                                <Ionicons name={goalIcon(f.icon)} size={16} color={T.muted} />
                            </View>
                            <View style={{ flex: 1, minWidth: 0 }}>
                                <Text style={[typography.body, { color: T.text }]} numberOfLines={1}>
                                    {f.name}
                                </Text>
                                <Text style={[typography.caption1, { color: T.muted, marginTop: 1 }]} numberOfLines={1}>
                                    {f.reached ? moneyShort(f.target) : `${moneyShort(f.saved)} of ${moneyShort(f.target)}`} · closed{" "}
                                    {shortDate(localYmd(f.closedAt))}
                                </Text>
                            </View>
                            <View style={[s.badge, { backgroundColor: c.bg }]}>
                                <Text style={[typography.caption1, { color: c.fg, fontWeight: "600" }]}>{f.reached ? "Made it" : "Closed"}</Text>
                            </View>
                        </Pressable>
                    );
                })}
            </View>
        </View>
    );
}

function localYmd(iso: string) {
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** How goals fill up, as three steps instead of a paragraph: pay in, bills and spending out, the rest to goals */
function MoneyFlow({ summary, T, isDark }: { summary: GoalsResponse["summary"]; T: Tokens; isDark: boolean }) {
    const colors = useStateColors(isDark);
    const weekly = summary?.spending?.weekly ?? summary?.usualWeeklySpend ?? 0;
    const rough = summary?.confidence === "low";
    const steps: { icon: keyof typeof Ionicons.glyphMap; title: string; detail?: string; c: GoalColors | { fg: string; bg: string } }[] = [
        { icon: "arrow-down", title: "Your pay comes in", detail: "Counted when you confirm it", c: colors.on_track },
        {
            icon: "arrow-up",
            title: "Bills and spending go out",
            detail: weekly > 0 ? `${rough ? "Roughly" : "About"} ${moneyShort(Math.round(weekly))} a week, plus bills` : undefined,
            c: colors.short,
        },
        { icon: "flag", title: "What's left goes to your goals", detail: "Soonest goal first", c: { fg: T.accent, bg: T.accentSoft } },
    ];
    return (
        <View style={[s.card, s.flow, { backgroundColor: T.card }]}>
            <Text style={[typography.subheadlineEmphasized, { color: T.text, marginBottom: 12 }]}>How your goals fill up</Text>
            {steps.map((st, i) => (
                <View key={st.title} style={s.flowRow}>
                    <View style={s.flowRail}>
                        <View style={[s.flowDot, { backgroundColor: st.c.bg }]}>
                            <Ionicons name={st.icon} size={15} color={st.c.fg} />
                        </View>
                        {i < steps.length - 1 ? <View style={[s.flowLine, { backgroundColor: T.separator }]} /> : null}
                    </View>
                    <View style={[s.flowText, i < steps.length - 1 && { paddingBottom: 14 }]}>
                        <Text style={[typography.body, { color: T.text }]}>{st.title}</Text>
                        {st.detail ? <Text style={[typography.footnote, { color: T.muted, marginTop: 1 }]}>{st.detail}</Text> : null}
                    </View>
                </View>
            ))}
        </View>
    );
}

const s = StyleSheet.create({
    body: { paddingHorizontal: 16, gap: 12 },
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
    fixRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
    fixIcon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
    actions: { flexDirection: "row", gap: 10, marginTop: 16 },
    action: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 40, borderRadius: 12 },
    editAction: { flex: 0, paddingHorizontal: 18 },
    note: { flexDirection: "row", gap: 8, alignItems: "flex-start", borderRadius: 12, padding: 12 },
    emptyWrap: { alignItems: "center", paddingHorizontal: 24, paddingTop: 60 },
    emptyBtn: { marginTop: 18, paddingHorizontal: 20, height: 40, borderRadius: 20, justifyContent: "center" },
    flow: { marginTop: 4 },
    flowRow: { flexDirection: "row", gap: 12 },
    flowRail: { alignItems: "center", width: 30 },
    flowDot: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
    flowLine: { width: 2, flex: 1, marginVertical: 3, borderRadius: 1 },
    flowText: { flex: 1, minWidth: 0, paddingTop: 4 },
    finishedTitle: { marginLeft: 16, marginBottom: 6, letterSpacing: 0.3 },
    finishedCard: { borderRadius: 16, paddingHorizontal: 16 },
    finishedRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
    finishedSep: { position: "absolute", top: 0, left: 44, right: 0, height: StyleSheet.hairlineWidth },
    finishedIcon: { width: 32, height: 32, borderRadius: 9, alignItems: "center", justifyContent: "center" },
});
