// src/modules/income/IncomeTop.tsx
//
// Top of the Income tab, above the list of money received:
//   DID THESE ARRIVE?  one card per payday (or one-off money) whose day has come:
//                      Received · Didn't get paid · "Different amount or date?"
//   Your pays          one row ("Next: Uber Eats, Thu 17 Dec"); the pays and what's coming up open
//                      in a sheet. With nothing set up yet, a card to set up your pay instead.
import React, { useState } from "react";
import { tapSuccess } from "@/src/lib/haptics";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@/src/components/Icon";
import { useQueryClient } from "@tanstack/react-query";
import { noAnswer } from "@/src/lib/optimisticSave";
import { showSaveFailed } from "@/src/lib/saveFailed";

import { typography } from "../../theme/typography";
import type { IncomeOverview, WaitingIncome } from "./api";
import { useConfirmIncome, useMissedIncome } from "./hooks/useIncomeApi";
import { dayName } from "./PayModal";
import { comingLabel } from "./PaysSheet";
import { RemovableRow, useAppearingIds } from "../../components/RemovableRow";
import type { Tokens } from "../cost/AddCostModal";

export function money(n: number) {
    if (!Number.isFinite(n)) return "$0.00";
    return `$${n.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** "$1,800" for whole dollars, "$612.35" otherwise */
export function moneyShort(n: number) {
    if (!Number.isFinite(n)) return "$0";
    const whole = Math.round(n * 100) % 100 === 0;
    return `$${n.toLocaleString("en-AU", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 })}`;
}


/** "today", "yesterday", "3 days ago", or the date */
function dueLabel(ymd: string, today: string) {
    const days = Math.round((Date.parse(today) - Date.parse(ymd)) / 86_400_000);
    if (days === 0) return "Due today";
    if (days === 1) return "Due yesterday";
    if (days > 1 && days < 7) return `Due ${days} days ago · ${dayName(ymd)}`;
    return `Due ${dayName(ymd)}`;
}

type Props = {
    data: IncomeOverview | undefined;
    loading: boolean;
    T: Tokens;
    isDark: boolean;
    onDifferent: (item: WaitingIncome) => void;
    onSetUpPay: () => void;
    onOpenPays: () => void;
    showReceivedHeading: boolean;
    /** No income at all: the empty state below the list offers "Set up your pay", so this card stays away */
    hideSetUp?: boolean;
};

export default function IncomeTop({ data, loading, T, isDark, onDifferent, onSetUpPay, onOpenPays, showReceivedHeading, hideSetUp }: Props) {
    // Several waiting: show the oldest, the rest behind "Show N more"
    const [showAllCards, setShowAllCards] = useState(false);
    const confirm = useConfirmIncome();
    const missed = useMissedIncome();
    const queryClient = useQueryClient();

    // Answering a card folds it away straight away (the rest slide up), without waiting for the server.
    // leaving: folding now. gone: folded, hidden until the refreshed list drops it. A failed save brings it back.
    const [leaving, setLeaving] = useState<Set<string>>(() => new Set());
    const [gone, setGone] = useState<Set<string>>(() => new Set());
    // The answer takes the card out of the saved list at once, so the card being folded is kept here (with
    // its place) until it has folded away
    const [held, setHeld] = useState<Record<string, { item: WaitingIncome; index: number }>>({});
    const without = (set: Set<string>, ids: string[]) => {
        const next = new Set(set);
        ids.forEach((id) => next.delete(id));
        return next;
    };
    const dropHeld = (ids: string[]) =>
        setHeld((h) => {
            const next = { ...h };
            ids.forEach((id) => delete next[id]);
            return next;
        });
    const markGone = (ids: string[]) => {
        setGone((g) => new Set([...g, ...ids]));
        setLeaving((l) => without(l, ids));
        dropHeld(ids);
    };
    const bringBack = (id: string) => {
        setLeaving((l) => without(l, [id]));
        setGone((g) => without(g, [id]));
        dropHeld([id]);
    };

    const live = data?.toConfirm ?? [];
    const withHeld = [...live];
    Object.values(held)
        .sort((a, b) => a.index - b.index)
        .forEach(({ item, index }) => {
            if (!withHeld.some((i) => i._id === item._id)) withHeld.splice(Math.min(index, withHeld.length), 0, item);
        });
    const waiting = withHeld.filter((i) => !i._id || !gone.has(i._id));
    const remaining = waiting.filter((i) => !i._id || !leaving.has(i._id));
    // The last one answered: the whole "Check your pay" section folds away instead
    const sectionLeaving = waiting.length > 0 && remaining.length === 0;
    // One at a time: the card being answered folds while the next one opens in its place
    const next = remaining[0];
    const shown = showAllCards ? waiting : waiting.filter((i) => i === next || (i._id && leaving.has(i._id)));
    const left = Math.max(remaining.length, 1); // for the counts, while the last one folds
    // A card that slides into view (the next one up, or "Show more") opens up instead of popping in
    const appearing = useAppearingIds(shown.map((i) => String(i._id)), { ready: !!data });

    if (loading && !data) {
        return (
            <View style={{ paddingVertical: 24 }}>
                <ActivityIndicator color={T.muted} />
            </View>
        );
    }
    if (!data) return null;

    const { upcoming, pays, today } = data;
    const activePays = pays.filter((p) => !p.stopped);

    /** Start folding a card away; it's kept on screen (in its place) while it folds */
    function startLeaving(item: WaitingIncome) {
        const id = item._id!;
        const index = waiting.findIndex((i) => i._id === id);
        setHeld((h) => ({ ...h, [id]: { item, index: Math.max(0, index) } }));
        setLeaving((l) => new Set(l).add(id));
    }

    /**
     * The answer couldn't be saved: the card is already back in the list, so say why, with Try again. With
     * no answer at all it may have saved anyway: look again first, and if the card has gone, say nothing.
     */
    async function answerFailed(item: WaitingIncome, error: unknown, again: () => void) {
        const id = item._id!;
        if (noAnswer(error)) {
            await queryClient.refetchQueries({ queryKey: ["income-overview"] }).catch(() => {});
            const ov = queryClient.getQueryData<IncomeOverview>(["income-overview"]);
            if (ov && !ov.toConfirm.some((i) => i._id === id)) return;
        }
        bringBack(id);
        showSaveFailed(`Couldn't save ${item.name}`, error, again);
    }

    function received(item: WaitingIncome) {
        const id = item._id;
        if (!id) return;
        startLeaving(item);
        // The row moves to Received on its own, so a tap you feel says it's done (no pop-up)
        tapSuccess();
        confirm.mutateAsync({ id, item }).catch((err) => answerFailed(item, err, () => received(item)));
    }

    function notPaid(item: WaitingIncome) {
        if (!item._id) return;
        Alert.alert("Didn't get paid?", `${item.name} on ${dayName(item.payday ?? item.date)} won't count as income.`, [
            { text: "Cancel", style: "cancel" },
            {
                text: "Didn't get paid",
                style: "destructive",
                onPress: () => sendMissed(item),
            },
        ]);
    }

    function sendMissed(item: WaitingIncome) {
        const id = item._id!;
        startLeaving(item);
        missed.mutateAsync({ id, item }).catch((err) => answerFailed(item, err, () => sendMissed(item)));
    }

    const card = { backgroundColor: T.card };
    const softBtn = isDark ? "rgba(255,255,255,0.10)" : "rgba(118,118,128,0.12)";

    return (
        <View>
            {/* ---------------- paydays to confirm ---------------- */}
            {waiting.length ? (
                <RemovableRow removing={sectionLeaving} onRemoved={() => markGone(waiting.map((i) => String(i._id)))}>
                    <Heading T={T} text={left === 1 ? "CHECK YOUR PAY" : `CHECK YOUR PAY · ${left}`} />
                    <Text style={[typography.footnote, s.intro, { color: T.muted }]}>
                        {left === 1
                            ? "This payday has come. Did the money reach your bank? Tap Received to count it as income."
                            : "These paydays have come. Did the money reach your bank? Tap Received to count each one as income."}
                    </Text>
                    {shown.map((item) => {
                        const id = String(item._id);
                        const busy = leaving.has(id);
                        return (
                            <RemovableRow key={id} removing={busy && !sectionLeaving} onRemoved={() => markGone([id])} appearing={appearing.has(id)}>
                            <View style={[s.confirmCard, card]} accessibilityLabel={`${item.name}, ${money(item.amount)}, ${dueLabel(item.payday ?? item.date, today)}`}>
                                <View style={s.confirmTop}>
                                    <View style={[s.icon, { backgroundColor: T.accentSoft }]}>
                                        <Ionicons name={item.pay ? "briefcase-outline" : "gift-outline"} size={18} color={T.accent} />
                                    </View>
                                    <View style={{ flex: 1, minWidth: 0 }}>
                                        <Text style={[typography.body, { color: T.text, fontWeight: "600" }]} numberOfLines={1}>
                                            {item.name}
                                        </Text>
                                        <Text style={[typography.footnote, { color: T.muted, marginTop: 2 }]} numberOfLines={2}>
                                            {dueLabel(item.payday ?? item.date, today)}
                                            {item.notes ? ` · ${item.notes}` : ""}
                                        </Text>
                                    </View>
                                    <Text style={[typography.body, { color: T.text, fontWeight: "600", fontVariant: ["tabular-nums"] }]}>{money(item.amount)}</Text>
                                </View>
                                <View style={s.btnRow}>
                                    <Pressable
                                        onPress={() => received(item)}
                                        disabled={busy}
                                        style={({ pressed }) => [s.btn, { backgroundColor: T.accent, opacity: pressed ? 0.85 : 1 }]}
                                        accessibilityRole="button"
                                        accessibilityLabel={`${item.name} received`}
                                    >
                                        <Ionicons name="checkmark" size={17} color="#fff" />
                                        <Text style={[typography.subheadlineEmphasized, { color: "#fff" }]}>Received</Text>
                                    </Pressable>
                                    <Pressable
                                        onPress={() => notPaid(item)}
                                        disabled={busy}
                                        style={({ pressed }) => [s.btn, { backgroundColor: softBtn, opacity: pressed ? 0.7 : 1 }]}
                                        accessibilityRole="button"
                                    >
                                        <Text style={[typography.subheadlineEmphasized, { color: T.text }]}>Didn't get paid</Text>
                                    </Pressable>
                                </View>
                                <Pressable onPress={() => onDifferent(item)} disabled={busy} hitSlop={6} style={({ pressed }) => [s.linkRow, { opacity: pressed ? 0.5 : 1 }]} accessibilityRole="button">
                                    <Text style={[typography.footnoteEmphasized, { color: T.accent }]}>Different amount or date?</Text>
                                </Pressable>
                            </View>
                            </RemovableRow>
                        );
                    })}
                    {waiting.length > 1 ? (
                        <RemovableRow removing={remaining.length <= 1 && !sectionLeaving}>
                        <Pressable onPress={() => setShowAllCards((v) => !v)} hitSlop={6} style={({ pressed }) => [s.moreRow, card, { opacity: pressed ? 0.6 : 1 }]} accessibilityRole="button">
                            <Text style={[typography.subheadlineEmphasized, { color: T.accent }]}>
                                {showAllCards ? "Show less" : `Show ${Math.max(left - 1, 1)} more ${left - 1 <= 1 ? "payday" : "paydays"} to check`}
                            </Text>
                            <Ionicons name={showAllCards ? "chevron-up" : "chevron-down"} size={15} color={T.accent} />
                        </Pressable>
                        </RemovableRow>
                    ) : null}
                </RemovableRow>
            ) : null}

            {/* ---------------- your pays: one row; the list and what's coming up open in a sheet ---------------- */}
            {pays.length === 0 && upcoming.length === 0 ? (
                hideSetUp ? null : (
                <Pressable onPress={onSetUpPay} style={({ pressed }) => [s.setupCard, card, { opacity: pressed ? 0.8 : 1 }]} accessibilityRole="button">
                    <View style={[s.setupIcon, { backgroundColor: T.accentSoft }]}>
                        <Ionicons name="calendar-outline" size={22} color={T.accent} />
                    </View>
                    <View style={{ flex: 1 }}>
                        <Text style={[typography.headline, { color: T.text }]}>Set up your pay</Text>
                        <Text style={[typography.footnote, { color: T.muted, marginTop: 2 }]}>
                            Tell us once how much and how often. On each payday we'll ask if it arrived.
                        </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={T.placeholder} />
                </Pressable>
                )
            ) : (
                <Pressable
                    onPress={onOpenPays}
                    style={({ pressed }) => [s.group, s.row, card, pressed ? { backgroundColor: isDark ? "#2C2C2E" : "#E5E5EA" } : null]}
                    accessibilityRole="button"
                >
                    <View style={[s.icon, { backgroundColor: T.accentSoft }]}>
                        <Ionicons name="briefcase-outline" size={18} color={T.accent} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={[typography.body, { color: T.text, fontWeight: "500" }]} numberOfLines={1}>
                            {pays.length === 0 ? "Coming up" : activePays.length === 1 && pays.length === 1 ? "Your pay" : `Your pays (${pays.length})`}
                        </Text>
                        <Text style={[typography.footnote, { color: T.muted, marginTop: 2 }]} numberOfLines={1}>
                            {/* A pay just changed: what's next is worked out again by the server */}
                            {data.updating ? "Updating…" : upcoming[0] ? `Next: ${upcoming[0].name}, ${comingLabel(upcoming[0].date, today)}` : "Nothing coming up"}
                        </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={T.placeholder} />
                </Pressable>
            )}

            {showReceivedHeading ? <Heading T={T} text="RECEIVED" /> : null}
        </View>
    );
}

function Heading({ text, T }: { text: string; T: Tokens }) {
    return <Text style={[s.heading, { color: T.muted }]}>{text}</Text>;
}

const s = StyleSheet.create({
    heading: { ...typography.footnote, letterSpacing: 0.3, paddingHorizontal: 6, paddingTop: 10, paddingBottom: 7 },
    confirmCard: { borderRadius: 14, padding: 14, marginBottom: 10, gap: 12 },
    confirmTop: { flexDirection: "row", alignItems: "center", gap: 12 },
    icon: { width: 34, height: 34, borderRadius: 9, alignItems: "center", justifyContent: "center" },
    btnRow: { flexDirection: "row", gap: 10 },
    btn: { flex: 1, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", height: 42, borderRadius: 12 },
    intro: { paddingHorizontal: 6, paddingBottom: 9, marginTop: -3 },
    moreRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 14, paddingVertical: 12, marginBottom: 10 },
    linkRow: { alignSelf: "center", paddingVertical: 2 },
    setupCard: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 14, padding: 14, marginBottom: 10 },
    setupIcon: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
    group: { borderRadius: 14, overflow: "hidden", marginBottom: 10 },
    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 11 },
    sep: { position: "absolute", top: 0, left: 60, right: 0, height: StyleSheet.hairlineWidth },
});
