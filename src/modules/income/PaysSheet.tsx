// src/modules/income/PaysSheet.tsx
//
// "Your pays", opened from the one row on the Income tab:
//   YOUR PAYS   each pay with its amount and next payday (tap to change, stop or delete it)
//   NEXT UP     the next 5 paydays and money dated ahead (later ones come by themselves)
// Adding a pay stays on the + button, so there's one place to add things.
import React, { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@/src/components/Icon";

import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import type { IncomeOverview, Pay } from "./api";
import { useTokens, type Tokens } from "../cost/AddCostModal";
import { SheetHeader } from "./AddIncomeModal";
import PayModal, { PER, dayName } from "./PayModal";
import EditIncomeModal from "./EditIncomeModal";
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

    const pays = data?.pays ?? [];
    // Just the next few; later ones appear on their own as their day gets closer
    const upcoming = (data?.upcoming ?? []).slice(0, NEXT_FEW);
    const today = data?.today ?? "";
    const softBtn = isDark ? "rgba(255,255,255,0.10)" : "rgba(118,118,128,0.12)";
    const pressedBg = isDark ? "#2C2C2E" : "#E5E5EA";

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
                                    <Pressable key={p._id} onPress={() => setPay(p)} style={({ pressed }) => [s.row, pressed ? { backgroundColor: pressedBg } : null]} accessibilityRole="button">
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
                                                    : `${moneyShort(p.amount)} ${PER[p.frequency]}${p.nextPayday ? ` · next ${dayName(p.nextPayday)}` : ""}`}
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
                    {upcoming.length ? (
                        <View style={[s.group, { backgroundColor: T.card }]}>
                            {upcoming.map((u, i) => {
                                const fromPay = u.pay ? pays.find((p) => p._id === u.pay) : undefined;
                                return (
                                    <Pressable
                                        key={`${u._id ?? u.pay}-${u.date}`}
                                        onPress={() => (u._id ? setIncomeId(u._id) : fromPay ? setPay(fromPay) : undefined)}
                                        style={({ pressed }) => [s.row, pressed ? { backgroundColor: pressedBg } : null]}
                                        accessibilityRole="button"
                                    >
                                        {i > 0 ? <View style={[s.sep, { backgroundColor: T.separator }]} /> : null}
                                        <View style={[s.icon, { backgroundColor: softBtn }]}>
                                            <Ionicons name={u.pay ? "time-outline" : "gift-outline"} size={17} color={T.muted} />
                                        </View>
                                        <View style={{ flex: 1, minWidth: 0 }}>
                                            <Text style={[typography.body, { color: T.text }]} numberOfLines={1}>
                                                {u.name}
                                            </Text>
                                            <Text style={[typography.footnote, { color: T.muted, marginTop: 2 }]} numberOfLines={1}>
                                                {u.pay ? comingLabel(u.date, today) : `One-off · ${comingLabel(u.date, today)}`}
                                            </Text>
                                        </View>
                                        <Text style={[typography.body, { color: T.muted, fontVariant: ["tabular-nums"] }]}>{money(u.amount)}</Text>
                                    </Pressable>
                                );
                            })}
                        </View>
                    ) : (
                        <Text style={[typography.footnote, s.foot, { color: T.muted }]}>Nothing in the next few weeks.</Text>
                    )}
                    {upcoming.length ? (
                        <Text style={[typography.footnote, s.foot, { color: T.muted }]}>
                            The next {upcoming.length === 1 ? "one" : upcoming.length} coming in. Later paydays are added by themselves, every week, fortnight or
                            month, so you never need to add them. On each payday we'll ask if the money arrived.
                        </Text>
                    ) : null}
                </ScrollView>
            </View>

            <PayModal open={pay !== undefined} pay={pay ?? null} onClose={() => setPay(undefined)} />
            <EditIncomeModal incomeId={incomeId} open={!!incomeId} onClose={() => setIncomeId(null)} />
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
