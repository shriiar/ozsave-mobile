// src/modules/income/PaysSheet.tsx
//
// "Your pays", opened from the one row on the Income tab:
//   YOUR PAYS   each pay with its amount and next payday (tap to change, stop or delete it)
//   NEXT UP     the next 5 paydays and money dated ahead (later ones come by themselves)
// Adding a pay stays on the + button, so there's one place to add things.
// Changes show at once; what the server works out (the next payday after a new schedule, what's coming
// up) shows "Updating…" until it has. A banner (Try again) here says when a change couldn't be saved.
import React, { useState } from "react";
import Toast from "react-native-toast-message";
import { createToastConfig } from "@/src/components/toastConfig";
import { isTempId } from "@/src/lib/optimisticSave";
import { showSaveFailed } from "@/src/lib/saveFailed";
import { useWaitingSaves } from "@/src/lib/offlineSaves";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@/src/components/Icon";

import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import type { IncomeOverview, Pay } from "./api";
import { useTokens, type Tokens } from "../cost/AddCostModal";
import { SheetHeader } from "./AddIncomeModal";
import PayModal, { PER, dayName } from "./PayModal";
import EditIncomeModal, { type EditIncomeDraft, type EditIncomeFailure } from "./EditIncomeModal";
import { money, moneyShort } from "./IncomeTop";

const NEXT_FEW = 5;

type Props = {
    open: boolean;
    data: IncomeOverview | undefined;
    onClose: () => void;
};

/** "Tomorrow", "Thu 17 Dec · in 2 days", or the date */
export function comingLabel(ymd: string, today: string) {
    const days = Math.round((Date.parse(ymd) - Date.parse(today)) / 86_400_000);
    if (days === 0) return "Today";
    if (days === 1) return "Tomorrow";
    if (days > 1 && days < 7) return `${dayName(ymd)} · in ${days} days`;
    return dayName(ymd);
}

export default function PaysSheet({ open, data, onClose }: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    // Opened on top of this sheet, so you come back to the list afterwards
    const [pay, setPay] = useState<Pay | undefined>(undefined);
    const [incomeId, setIncomeId] = useState<string | null>(null);
    const [editDraft, setEditDraft] = useState<EditIncomeDraft | null>(null);
    const editing = (data?.upcoming ?? []).find((u) => u._id && u._id === incomeId);

    const pays = data?.pays ?? [];
    // Just the next few; later ones appear on their own as their day gets closer
    const upcoming = (data?.upcoming ?? []).slice(0, NEXT_FEW);
    const today = data?.today ?? "";
    const softBtn = isDark ? "rgba(255,255,255,0.10)" : "rgba(118,118,128,0.12)";
    const pressedBg = isDark ? "#2C2C2E" : "#E5E5EA";
    // Money dated ahead added with no internet: faded, "Waiting for internet", until it's sent
    const unsent = useWaitingSaves("income-save");
    const isWaiting = (u: { clientId?: string | null }) => !!u.clientId && unsent.tags.has(String(u.clientId));

    /** Still on its way to the server (just added): can't be opened yet */
    function stillSaving(id: string | null | undefined, name: string) {
        if (!isTempId(id)) return false;
        const waiting = (data?.upcoming ?? []).some((u) => u._id === id && isWaiting(u));
        const text1 = waiting ? `${name} will be sent when you're back online` : `Still saving ${name}…`;
        Toast.show({ type: "info", text1, position: "top", visibilityTime: 2000, onPress: () => Toast.hide() });
        return true;
    }
    function openPay(p: Pay) {
        if (stillSaving(p._id, p.name)) return;
        setPay(p);
    }
    function openIncome(id: string, name: string) {
        if (stillSaving(id, name)) return;
        setEditDraft(null);
        setIncomeId(id);
    }
    /** An edit to money still to come couldn't be saved: it's back as it was; Try again opens it with what was entered */
    function onEditFailed({ id, name, draft, error }: EditIncomeFailure) {
        showSaveFailed(`Couldn't save ${name || "this"}`, error, () => {
            setEditDraft(draft);
            setIncomeId(id);
        });
    }

    return (
        <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
            <View style={{ flex: 1, backgroundColor: T.page }}>
                <SheetHeader title={pays.length === 1 ? "Your pay" : "Your pays"} onClose={onClose} saving={false} isDark={isDark} T={T} />
                <ScrollView contentContainerStyle={s.body}>
                    {pays.length ? (
                        <>
                            <Heading T={T} text={pays.length === 1 ? "YOUR PAY" : "YOUR PAYS"} />
                            <View style={[s.group, { backgroundColor: T.card }]}>
                                {pays.map((p, i) => (
                                    <Pressable key={p.clientId || p._id} onPress={() => openPay(p)} style={({ pressed }) => [s.row, pressed ? { backgroundColor: pressedBg } : null]} accessibilityRole="button">
                                        {i > 0 ? <View style={[s.sep, { backgroundColor: T.separator }]} /> : null}
                                        <View style={[s.icon, { backgroundColor: p.stopped ? softBtn : T.accentSoft }]}>
                                            <Ionicons name="briefcase-outline" size={18} color={p.stopped ? T.muted : T.accent} />
                                        </View>
                                        <View style={{ flex: 1, minWidth: 0 }}>
                                            <Text style={[typography.body, { color: p.stopped ? T.muted : T.text, fontWeight: "500" }]} numberOfLines={1}>
                                                {p.name}
                                            </Text>
                                            <Text style={[typography.footnote, { color: T.muted, marginTop: 2 }]} numberOfLines={1}>
                                                {p.stopped
                                                    ? `Stopped · was ${moneyShort(p.amount)} ${PER[p.frequency]}`
                                                    : `${moneyShort(p.amount)} ${PER[p.frequency]}${p.updating ? " · Updating…" : p.nextPayday ? ` · next ${dayName(p.nextPayday)}` : ""}`}
                                            </Text>
                                        </View>
                                        <Ionicons name="chevron-forward" size={16} color={T.placeholder} />
                                    </Pressable>
                                ))}
                            </View>
                            <Text style={[typography.footnote, s.foot, { color: T.muted }]}>Tap a pay to change its amount, stop it or delete it.</Text>
                        </>
                    ) : null}

                    <Heading T={T} text="NEXT UP" />
                    {data?.updating ? (
                        // A pay just changed: the server works out the paydays coming up again
                        <Text style={[typography.footnote, s.foot, { color: T.muted }]}>Updating…</Text>
                    ) : upcoming.length ? (
                        <View style={[s.group, { backgroundColor: T.card }]}>
                            {upcoming.map((u, i) => {
                                const fromPay = u.pay ? pays.find((p) => p._id === u.pay) : undefined;
                                const waiting = isWaiting(u);
                                const faded = waiting ? { opacity: 0.5 } : null;
                                return (
                                    <Pressable
                                        key={`${u._id ?? u.pay}-${u.date}`}
                                        onPress={() => (u._id ? openIncome(u._id, u.name) : fromPay ? openPay(fromPay) : undefined)}
                                        style={({ pressed }) => [s.row, pressed ? { backgroundColor: pressedBg } : null]}
                                        accessibilityRole="button"
                                    >
                                        {i > 0 ? <View style={[s.sep, { backgroundColor: T.separator }]} /> : null}
                                        <View style={[s.icon, { backgroundColor: softBtn }, faded]}>
                                            <Ionicons name={u.pay ? "time-outline" : "gift-outline"} size={17} color={T.muted} />
                                        </View>
                                        <View style={{ flex: 1, minWidth: 0 }}>
                                            <Text style={[typography.body, { color: T.text }, faded]} numberOfLines={1}>
                                                {u.name}
                                            </Text>
                                            <Text style={[typography.footnote, { color: T.muted, marginTop: 2 }]} numberOfLines={1}>
                                                {waiting ? "Waiting for internet" : u.pay ? comingLabel(u.date, today) : `One-off · ${comingLabel(u.date, today)}`}
                                            </Text>
                                        </View>
                                        <Text style={[typography.body, { color: T.muted, fontVariant: ["tabular-nums"] }, faded]}>{money(u.amount)}</Text>
                                    </Pressable>
                                );
                            })}
                        </View>
                    ) : (
                        <Text style={[typography.footnote, s.foot, { color: T.muted }]}>Nothing in the next few weeks.</Text>
                    )}
                    {upcoming.length && !data?.updating ? (
                        <Text style={[typography.footnote, s.foot, { color: T.muted }]}>
                            The next {upcoming.length === 1 ? "one" : upcoming.length} coming in. Later paydays are added by themselves, every week, fortnight or
                            month, so you never need to add them. On each payday we'll ask if the money arrived.
                        </Text>
                    ) : null}
                </ScrollView>
            </View>

            <PayModal open={pay !== undefined} pay={pay ?? null} onClose={() => setPay(undefined)} />
            <EditIncomeModal
                incomeId={incomeId}
                open={!!incomeId}
                seed={editing ? { name: editing.name, amount: editing.amount, date: editing.date, notes: editing.notes, status: editing.status, pay: editing.pay } : null}
                draft={editDraft}
                onSaveFailed={onEditFailed}
                onClose={() => {
                    setIncomeId(null);
                    setEditDraft(null);
                }}
            />
            {/* Banners show over this sheet while it's open (the app's own banner sits under it) */}
            <Toast config={createToastConfig(resolvedTheme)} topOffset={12} />
        </Modal>
    );
}

function Heading({ text, T }: { text: string; T: Tokens }) {
    return <Text style={[s.heading, { color: T.muted }]}>{text}</Text>;
}

const s = StyleSheet.create({
    body: { paddingHorizontal: 16, paddingBottom: 40 },
    heading: { ...typography.footnote, letterSpacing: 0.3, paddingHorizontal: 12, paddingTop: 18, paddingBottom: 7 },
    foot: { paddingHorizontal: 12, paddingTop: 7 },
    group: { borderRadius: 14, overflow: "hidden" },
    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 11 },
    sep: { position: "absolute", top: 0, left: 60, right: 0, height: StyleSheet.hairlineWidth },
    icon: { width: 34, height: 34, borderRadius: 9, alignItems: "center", justifyContent: "center" },
});
