// src/modules/goals/GoalsPage.tsx
// Goals: a page in the Home tab (opened from the Dashboard's "Your goals" card), with "‹ Dashboard" to go
// back and the tab bar still underneath. Sheets open on top of it for adding and editing.
//
//   [unconfirmed pay]  "Your $900 pay from Fri 12 Dec isn't confirmed yet", while it still counts as coming
//   one card per goal, the ones that need something first (short, tight, on track, ready, date passed):
//     icon · name · badge ("$738 short", "Tight", "On track", "Ready", "Date passed")
//     one sentence: "Put aside $95 each pay and it's ready by 30 Jun" / "You'll have $7,262 by 15 Jan"
//     bar · "$420 put aside of $8,000"
//     short: Ways to close the gap: "Move the date to 26 Jan" first, then a cut or two (never "earn more")
//     ready: [I bought it] [Not yet]      date passed: [More time] [Close]
//     tap a card to edit it (amount, date, what you have for it)
//   How this works (tap to open): pay in → bills and usual spending out → what's left to goals
//   Finished goals: closed ones, latest first (tap to remove from the list)
import React, { useRef, useState } from "react";
import Reanimated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { EASE, MOVE_MS, sectionIn, sectionOut, smoothLayout } from "../dashboard/components/period/motion";
import { RollingNumber } from "../../components/RollingText";
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import Toast from "react-native-toast-message";
import { useQueryClient } from "@tanstack/react-query";
import { noAnswer } from "../../lib/optimisticSave";
import { showSaveFailed } from "../../lib/saveFailed";
import { Ionicons } from "@/src/components/Icon";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { LargeTitleHeader, backHeaderHeightEstimate, useSafeTop } from "../../components/LargeTitleHeader";
import { usePullRefresh } from "../../hooks/usePullRefresh";
import { useRemountOnThemeRefocus } from "../../hooks/useRemountOnThemeRefocus";
import { useTokens, type Tokens } from "../cost/AddCostModal";
import { GOALS_KEY, useCloseGoal, useDeleteGoal, useEditGoal, useGoals, useGoalsSaving, type FinishedGoal, type Goal, type GoalPayload, type GoalsResponse, type UnconfirmedIncome } from "./api";
import { hasTag, isUpdating } from "./optimistic";
import { badgeText, barLine, byAttention, categoryLabel, goalIcon, lowerTo, suggestionDetail, suggestionTitle, suggestionsFor, goalSentence, moneyShort, nearDate, progressOf, shortDate, useStateColors, goalColors, type GoalColors } from "./format";
import GoalModal, { type GoalDraft, type GoalFailure } from "./GoalModal";
import MoreTimeModal from "./MoreTimeModal";
import { useWaitingSaves, waitingText } from "../../lib/offlineSaves";
import { StatusPill } from "../../components/StatusPill";

export default function GoalsPage() {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const insets = useSafeAreaInsets();
    const colors = useStateColors(isDark);
    const q = useGoals();
    const goals = [...(q.data?.goals ?? [])].sort(byAttention);
    const summary = q.data?.summary ?? null;
    const waiting = (summary?.unconfirmedIncome ?? []).filter((u) => u.counted);

    // undefined = closed, null = new goal
    const [editing, setEditing] = useState<Goal | null | undefined>(undefined);
    const [howOpen, setHowOpen] = useState(false);
    const [moreTimeFor, setMoreTimeFor] = useState<Goal | null>(null);
    const finished = q.data?.finished ?? [];
    const closeGoal = useCloseGoal();
    const deleteGoal = useDeleteGoal();
    const editGoal = useEditGoal();
    const queryClient = useQueryClient();
    const savingIds = useGoalsSaving();
    // Added with no internet: waiting to be sent ("No internet: 1 waiting to send", "Waiting for internet")
    const unsent = useWaitingSaves("goal-save");
    const waitText = waitingText(unsent.count);
    const isWaiting = (g: { clientId?: string | null }) => !!g.clientId && unsent.tags.has(String(g.clientId));
    // Try again after a failed save: what was typed then
    const [editDraft, setEditDraft] = useState<GoalDraft | null>(null);
    const [moreTimeDraft, setMoreTimeDraft] = useState<string | null>(null);

    /** The goals as they are now (a Try again tapped later finds the goal as it is then) */
    const current = () => queryClient.getQueryData<GoalsResponse>(GOALS_KEY);
    const openNow = (id: string) => current()?.goals.find((g) => g._id === id) ?? null;

    /**
     * No answer came back, so the server may have saved it anyway: reload, and say nothing if it did
     * (`done` looks at the reloaded goals).
     */
    async function savedAnyway(error: unknown, done: (data: GoalsResponse | undefined) => boolean) {
        if (!noAnswer(error)) return false;
        await queryClient.refetchQueries({ queryKey: GOALS_KEY, type: "active" }).catch(() => {});
        return done(current());
    }

    /**
     * A goal still on its way to the server (new, or just changed) can't be opened yet: it would show
     * the figures from before. Says so and returns true.
     */
    function stillSaving(g: { _id: string; name: string; updating?: boolean }) {
        if (!isUpdating(g) && !savingIds.has(String(g._id))) return false;
        const text1 = isWaiting(g as any) ? `${g.name} will be sent when you're back online` : `Still saving ${g.name}…`;
        Toast.show({ type: "info", text1, position: "top", visibilityTime: 2000, onPress: () => Toast.hide() });
        return true;
    }

    function openEdit(g: Goal | null) {
        if (g && stillSaving(g)) return;
        setEditDraft(null);
        setEditing(g);
    }

    function openMoreTime(g: Goal) {
        if (stillSaving(g)) return;
        setMoreTimeDraft(null);
        setMoreTimeFor(g);
    }

    /** The goal sheet's save didn't go through: the card's back as it was; Try again opens what was typed */
    async function onSaveFailed({ goalId, name, draft, error }: GoalFailure) {
        if (!goalId && draft.clientId && (await savedAnyway(error, (d) => hasTag(d, draft.clientId!)))) return;
        showSaveFailed(`Couldn't save ${name}`, error, () => {
            const g = goalId ? openNow(goalId) : null;
            if (goalId && !g) return;
            setEditDraft(draft);
            setEditing(g);
        });
    }

    /** A one-tap change on a card (move the date, lower it, "Not yet") didn't go through */
    function change(g: Goal, payload: Partial<GoalPayload>) {
        const { _id: id, name } = g;
        const send = () => editGoal.mutateAsync({ id, name, payload }).catch(failed);
        const failed = (error: unknown) =>
            showSaveFailed(`Couldn't save ${name}`, error, () => {
                if (openNow(id)) send();
            });
        send();
    }

    /** Close it: it moves to Finished goals at once; if the server says no, it comes back with a banner */
    function close(g: Goal, kept: boolean) {
        const { _id: id, name } = g;
        const send = () => closeGoal.mutateAsync({ id, kept }).catch(failed);
        const failed = async (error: unknown) => {
            if (await savedAnyway(error, (d) => !!d?.finished?.some((f) => f._id === id))) return;
            showSaveFailed(`Couldn't close ${name}`, error, () => {
                if (openNow(id)) send();
            });
        };
        send();
    }

    /** Delete a goal (from its sheet, or a finished one): it goes at once; comes back with a banner on a fail */
    function onDeleteFailed({ goalId, name, error }: { goalId: string; name: string; error: unknown }) {
        const send = () => deleteGoal.mutateAsync(goalId).catch((e) => onDeleteFailed({ goalId, name, error: e }));
        void (async () => {
            const gone = (d: GoalsResponse | undefined) => !d?.goals.some((g) => g._id === goalId) && !d?.finished?.some((f) => f._id === goalId);
            if (await savedAnyway(error, gone)) return;
            showSaveFailed(`Couldn't delete ${name}`, error, () => {
                if (!gone(current())) send();
            });
        })();
    }

    /** "More time" didn't go through: the old date's back; Try again opens the sheet with the date picked */
    function onMoreTimeFailed({ goalId, name, deadline, error }: { goalId: string; name: string; deadline: string; error: unknown }) {
        showSaveFailed(`Couldn't save ${name}`, error, () => {
            const g = openNow(goalId);
            if (!g) return;
            setMoreTimeDraft(deadline);
            setMoreTimeFor(g);
        });
    }

    /** "Close this goal": asks what happened to the money (it changes the other goals) */
    function askClose(g: Goal) {
        if (stillSaving(g)) return;
        const closeIt = (kept: boolean) => close(g, kept);
        if (g.saved <= 0) {
            Alert.alert(`Close ${g.name}?`, "It moves to Finished goals.", [
                { text: "Cancel", style: "cancel" },
                { text: "Close goal", onPress: () => closeIt(false) },
            ]);
            return;
        }
        const others = goals.some((o) => o._id !== g._id && o.daysLeft >= 0 && o.state !== "reached");
        Alert.alert(
            `Close ${g.name}?`,
            `What happened to the ${moneyShort(g.saved)}?` + (others ? "\n\nIf you still have it, it goes towards your other goals." : ""),
            [
                { text: "I spent it", onPress: () => closeIt(false) },
                { text: "I still have it", onPress: () => closeIt(true) },
                { text: "Cancel", style: "cancel" },
            ],
        );
    }

    /** Short goal, one tap: move it to a date that gets it there (and keeps the other goals where they are) */
    function askMoveDate(g: Goal) {
        if (!g.moveTo || stillSaving(g)) return;
        const day = g.moveTo;
        Alert.alert(`Move ${g.name} to ${shortDate(day)}?`, `You'll have the full ${moneyShort(g.target)} by then, and your other goals stay on course.`, [
            { text: "Cancel", style: "cancel" },
            { text: "Move date", onPress: () => change(g, { deadline: day }) },
        ]);
    }

    /** Short goal with nothing worth skipping: make it the amount it does reach by its date */
    function askLower(g: Goal) {
        const amount = lowerTo(g);
        if (!amount || stillSaving(g)) return;
        Alert.alert(`Lower ${g.name} to ${moneyShort(amount)}?`, `That's what you'll have by ${shortDate(g.deadline)}. You can raise it again any time.`, [
            { text: "Cancel", style: "cancel" },
            { text: "Lower it", onPress: () => change(g, { target: amount }) },
        ]);
    }

    /** Ready: they bought it, so it's done (the money's been spent on it) */
    function askBought(g: Goal) {
        if (stillSaving(g)) return;
        Alert.alert(`Bought ${g.name}?`, "Nice one. It moves to Finished goals.", [
            { text: "Cancel", style: "cancel" },
            { text: "Yes, I bought it", onPress: () => close(g, false) },
        ]);
    }

    /** Ready but not bought yet: it keeps its money and stops asking */
    function notYet(g: Goal) {
        if (stillSaving(g)) return;
        change(g, { notYet: true });
    }

    function askRemove(f: FinishedGoal) {
        if (stillSaving(f)) return;
        Alert.alert(`Remove ${f.name}?`, "It comes off your Finished goals. Nothing else changes.", [
            { text: "Cancel", style: "cancel" },
            {
                text: "Remove",
                style: "destructive",
                onPress: () => deleteGoal.mutateAsync(f._id).catch((error) => onDeleteFailed({ goalId: f._id, name: f.name, error })),
            },
        ]);
    }

    const page = isDark ? "#000000" : "#F2F2F7";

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
                actions={[{ icon: "add", label: "New goal", primary: true, onPress: () => openEdit(null) }]}
            />
            {waitText ? <StatusPill text={waitText} offline isDark={isDark} top={topInset} /> : null}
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
                        <Pressable onPress={() => openEdit(null)} style={({ pressed }) => [s.emptyBtn, { backgroundColor: T.accentSoft, opacity: pressed ? 0.7 : 1 }]}>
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
                        // Saving: no state yet, so no state colour (the bar shows what you have, in grey)
                        c={isUpdating(g) ? colors.past : goalColors(colors, g)}
                        updating={isUpdating(g)}
                        waiting={isWaiting(g)}
                        T={T}
                        isDark={isDark}
                        onEdit={() => openEdit(g)}
                        onMoreTime={() => openMoreTime(g)}
                        onClose={() => askClose(g)}
                        onMoveDate={() => askMoveDate(g)}
                        onLower={() => askLower(g)}
                        onBought={() => askBought(g)}
                        onNotYet={() => notYet(g)}
                    />
                ))}

                {goals.length ? (
                    <Pressable onPress={() => setHowOpen((v) => !v)} style={({ pressed }) => [s.howLink, { opacity: pressed ? 0.6 : 1 }]} accessibilityRole="button">
                        <Ionicons name="help-circle-outline" size={16} color={T.muted} />
                        <Text style={[typography.footnote, { color: T.muted }]}>How this works</Text>
                        <Chevron open={howOpen} color={T.muted} />
                    </Pressable>
                ) : null}
                {/* Opens and closes with the Dashboard's ease; what's below glides to make room */}
                {goals.length && howOpen ? (
                    <Reanimated.View entering={sectionIn} exiting={sectionOut}>
                        <MoneyFlow summary={summary} T={T} isDark={isDark} />
                    </Reanimated.View>
                ) : null}

                {finished.length ? (
                    <Reanimated.View layout={smoothLayout}>
                        <Finished items={finished} onPress={askRemove} T={T} isDark={isDark} />
                    </Reanimated.View>
                ) : null}
            </ScrollView>

            <GoalModal
                open={editing !== undefined}
                goal={editing ?? null}
                draft={editDraft}
                onClose={() => setEditing(undefined)}
                onSaveFailed={onSaveFailed}
                onDeleteFailed={onDeleteFailed}
            />
            <MoreTimeModal goal={moreTimeFor} draftDeadline={moreTimeDraft} onClose={() => setMoreTimeFor(null)} onSaveFailed={onMoreTimeFailed} />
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
    updating,
    waiting,
    T,
    isDark,
    onEdit,
    onMoreTime,
    onClose,
    onMoveDate,
    onLower,
    onBought,
    onNotYet,
}: {
    goal: Goal;
    c: GoalColors;
    /** Changed here and still saving: what the server works out isn't known yet */
    updating?: boolean;
    /** Added with no internet and not sent yet: faded, "Waiting for internet" */
    waiting?: boolean;
    T: Tokens;
    isDark: boolean;
    onEdit: () => void;
    onMoreTime: () => void;
    onClose: () => void;
    onMoveDate: () => void;
    onLower: () => void;
    onBought: () => void;
    onNotYet: () => void;
}) {
    const softBtn = isDark ? "rgba(255,255,255,0.10)" : "rgba(118,118,128,0.12)";
    // While saving, everything the server works out (on track / short, each pay, ways to close the gap,
    // the buttons for a ready or passed goal) waits for it; what was typed (name, amount, what you have) shows
    const open = updating || (g.state !== "reached" && g.state !== "past");
    const [before, bold, after] = goalSentence(g);
    const cuts = g.state === "short" ? suggestionsFor(g) : [];
    const gap = Math.ceil(g.gap - 0.005);
    const covered = Math.min(gap, cuts.reduce((sum, w) => sum + Math.round(w.saves), 0));
    // Nothing to skip that's worth it: offer a smaller goal it does reach
    const lower = g.state === "short" && !cuts.length ? lowerTo(g) : null;

    return (
        <Pressable
            onPress={g.state === "past" && !updating ? undefined : onEdit}
            style={({ pressed }) => [s.card, { backgroundColor: T.card, opacity: pressed ? 0.85 : 1 }]}
            accessibilityRole={g.state === "past" ? undefined : "button"}
            accessibilityHint={g.state === "past" ? undefined : "Edit this goal"}
        >
            <View style={s.head}>
                <View style={[s.icon, { backgroundColor: softBtn }, waiting ? { opacity: 0.5 } : null]}>
                    <Ionicons name={goalIcon(g.icon)} size={19} color={T.muted} />
                </View>
                <Text style={[typography.headline, { color: T.text, flex: 1, minWidth: 0 }, waiting ? { opacity: 0.5 } : null]} numberOfLines={1}>
                    {g.name}
                </Text>
                {updating ? null : (
                    <View style={[s.badge, { backgroundColor: c.bg }]}>
                        <Text style={[typography.caption1, { color: c.fg, fontWeight: "600" }]}>{badgeText(g)}</Text>
                    </View>
                )}
            </View>

            {updating ? (
                <Text style={[typography.body, { color: T.muted, marginTop: 12 }]}>{waiting ? "Waiting for internet" : "Updating…"}</Text>
            ) : (
                <Text style={[typography.body, { color: T.text, marginTop: 12 }]}>
                    {before}
                    <Text style={{ fontWeight: "600" }}>{bold}</Text>
                    {after}
                </Text>
            )}

            <View style={[s.track, { backgroundColor: softBtn }]}>
                <Reanimated.View layout={smoothLayout} style={[s.fill, { width: `${progressOf(g) * 100}%`, backgroundColor: c.bar }]} />
            </View>
            {open ? (
                <View style={{ marginTop: 6 }}>
                    <RollingNumber value={g.saved} text={barLine(g)} height={18} style={[typography.footnote, { color: T.muted }]} />
                </View>
            ) : null}

            {g.state === "short" && !updating ? (
                <View style={[s.block, { borderTopColor: T.separator }]}>
                    <Text style={[typography.footnote, { color: T.muted, marginBottom: 2 }]}>Ways to close the gap</Text>
                    {g.moveTo ? (
                        <FixRow icon="calendar-outline" title={`Move the date to ${nearDate(g.moveTo)}`} detail="Closes the whole gap" onPress={onMoveDate} T={T} />
                    ) : null}
                    {lower ? (
                        <FixRow icon="remove-circle-outline" title={`Lower it to ${moneyShort(lower)}`} detail={`What you'll have by ${nearDate(g.deadline)}`} onPress={onLower} T={T} />
                    ) : null}
                    {cuts.map((w) => (
                        <View key={`${w.kind}-${w.category}`} style={s.wayRow}>
                            <View style={{ flex: 1, minWidth: 0 }}>
                                <Text style={[typography.subheadline, { color: T.text }]}>{suggestionTitle(w, g.deadline)}</Text>
                                <Text style={[typography.footnote, { color: T.muted, marginTop: 1 }]}>{suggestionDetail(w)}</Text>
                            </View>
                            <View style={{ alignItems: "flex-end" }}>
                                <Text style={[typography.subheadline, { color: isDark ? "#30D158" : "#248A3D", fontVariant: ["tabular-nums"] }]}>
                                    +{moneyShort(Math.round(w.saves))}
                                </Text>
                                <Text style={[typography.caption1, { color: T.muted, marginTop: 1 }]}>by {nearDate(g.deadline)}</Text>
                            </View>
                        </View>
                    ))}
                    <Text style={[typography.footnote, { color: T.muted, marginTop: 4 }]}>
                        {cuts.length
                            ? covered >= gap
                                ? "Doing these closes the whole gap"
                                : `These cover ${moneyShort(covered)} of the ${moneyShort(gap)}`
                            : g.moveTo || lower
                              ? "Or tap the goal to change it yourself"
                              : "Tap the goal to change the amount or the date"}
                    </Text>
                </View>
            ) : null}

            {g.state === "reached" && !updating ? (
                g.notYet ? (
                    <View style={s.actions}>
                        <ActionButton icon="bag-check-outline" label="I bought it" onPress={onBought} T={T} soft={softBtn} />
                    </View>
                ) : (
                    <View style={s.actions}>
                        <ActionButton icon="bag-check-outline" label="I bought it" onPress={onBought} main T={T} soft={softBtn} />
                        <ActionButton icon="time-outline" label="Not yet" onPress={onNotYet} T={T} soft={softBtn} />
                    </View>
                )
            ) : null}

            {g.state === "past" && !updating ? (
                <View style={s.actions}>
                    <ActionButton icon="calendar-outline" label="More time" onPress={onMoreTime} main T={T} soft={softBtn} />
                    <ActionButton icon="checkmark-done-outline" label="Close" onPress={onClose} T={T} soft={softBtn} />
                </View>
            ) : null}
        </Pressable>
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
    wayRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 5 },
    fixRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
    fixIcon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
    actions: { flexDirection: "row", gap: 10, marginTop: 16 },
    action: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 40, borderRadius: 12 },
    editAction: { flex: 0, paddingHorizontal: 18 },
    howLink: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingVertical: 6 },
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

/** A chevron that turns to point up while open, instead of swapping icons */
function Chevron({ open, color }: { open: boolean; color: string }) {
    const turn = useSharedValue(open ? 1 : 0);
    React.useEffect(() => {
        turn.value = withTiming(open ? 1 : 0, { duration: MOVE_MS, easing: EASE });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);
    const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 180}deg` }] }));
    return (
        <Reanimated.View style={style}>
            <Ionicons name="chevron-down" size={14} color={color} />
        </Reanimated.View>
    );
}
