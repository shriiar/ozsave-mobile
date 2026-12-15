// src/modules/income/IncomeTop.tsx
//
// Top of the Income tab, above the list of money received:
//   DID THESE ARRIVE?  one card per payday (or one-off money) whose day has come:
//                      Received · Didn't get paid · "Different amount or date?"
//   YOUR PAY           the pays you've set up (or a card to set one up)
//   COMING UP          the next paydays and money dated ahead
import React, { useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Toast from "react-native-toast-message";

import { typography } from "../../theme/typography";
import type { IncomeOverview, Pay, WaitingIncome } from "./api";
import { useConfirmIncome, useMissedIncome } from "./hooks/useIncomeApi";
import { PER, dayName } from "./PayModal";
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

const errText = (err: any) => err?.response?.data?.message || err?.message || "Try again.";

/** "today", "yesterday", "3 days ago", or the date */
function dueLabel(ymd: string, today: string) {
    const days = Math.round((Date.parse(today) - Date.parse(ymd)) / 86_400_000);
    if (days === 0) return "Due today";
    if (days === 1) return "Due yesterday";
    if (days > 1 && days < 7) return `Due ${days} days ago · ${dayName(ymd)}`;
    return `Due ${dayName(ymd)}`;
}

function comingLabel(ymd: string, today: string) {
    const days = Math.round((Date.parse(ymd) - Date.parse(today)) / 86_400_000);
    if (days === 1) return "Tomorrow";
    if (days > 1 && days < 7) return `${dayName(ymd)} · in ${days} days`;
    return dayName(ymd);
}

type Props = {
    data: IncomeOverview | undefined;
    loading: boolean;
    T: Tokens;
    isDark: boolean;
    onDifferent: (item: WaitingIncome) => void;
    onOpenPay: (pay: Pay | null) => void;
    onOpenIncome: (id: string) => void;
    showReceivedHeading: boolean;
};

export default function IncomeTop({ data, loading, T, isDark, onDifferent, onOpenPay, onOpenIncome, showReceivedHeading }: Props) {
    const [showAllComing, setShowAllComing] = useState(false);
    const [busyId, setBusyId] = useState<string | null>(null);
    const confirm = useConfirmIncome();
    const missed = useMissedIncome();

    if (loading && !data) {
        return (
            <View style={{ paddingVertical: 24 }}>
                <ActivityIndicator color={T.muted} />
            </View>
        );
    }
    if (!data) return null;

    const { toConfirm, upcoming, pays, today } = data;
    const activePays = pays.filter((p) => !p.stopped);
    const coming = showAllComing ? upcoming : upcoming.slice(0, 4);

    function received(item: WaitingIncome) {
        if (!item._id) return;
        setBusyId(item._id);
        confirm.mutate(
            { id: item._id },
            {
                onSuccess: () => Toast.show({ type: "success", text1: "Received", text2: `${item.name} · ${money(item.amount)}`, position: "top" }),
                onError: (err) => Toast.show({ type: "error", text1: "Couldn't save", text2: errText(err), position: "top" }),
                onSettled: () => setBusyId(null),
            }
        );
    }

    function notPaid(item: WaitingIncome) {
        if (!item._id) return;
        Alert.alert("Didn't get paid?", `${item.name} on ${dayName(item.payday ?? item.date)} won't count as income.`, [
            { text: "Cancel", style: "cancel" },
            {
                text: "Didn't get paid",
                style: "destructive",
                onPress: () => {
                    setBusyId(item._id);
                    missed.mutate(
                        { id: item._id! },
                        {
                            onError: (err) => Toast.show({ type: "error", text1: "Couldn't save", text2: errText(err), position: "top" }),
                            onSettled: () => setBusyId(null),
                        }
                    );
                },
            },
        ]);
    }

    const card = { backgroundColor: T.card };
    const softBtn = isDark ? "rgba(255,255,255,0.10)" : "rgba(118,118,128,0.12)";

    return (
        <View>
            {/* ---------------- paydays to confirm ---------------- */}
            {toConfirm.length ? (
                <>
                    <Heading T={T} text={toConfirm.length === 1 ? "DID THIS ARRIVE?" : `DID THESE ARRIVE? · ${toConfirm.length}`} />
                    {toConfirm.map((item) => {
                        const busy = busyId === item._id;
                        return (
                            <View key={item._id} style={[s.confirmCard, card]} accessibilityLabel={`${item.name}, ${money(item.amount)}, ${dueLabel(item.payday ?? item.date, today)}`}>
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
                                        {busy && confirm.isPending ? (
                                            <ActivityIndicator size="small" color="#fff" />
                                        ) : (
                                            <>
                                                <Ionicons name="checkmark" size={17} color="#fff" />
                                                <Text style={[typography.subheadlineEmphasized, { color: "#fff" }]}>Received</Text>
                                            </>
                                        )}
                                    </Pressable>
                                    <Pressable
                                        onPress={() => notPaid(item)}
                                        disabled={busy}
                                        style={({ pressed }) => [s.btn, { backgroundColor: softBtn, opacity: pressed ? 0.7 : 1 }]}
                                        accessibilityRole="button"
                                    >
                                        {busy && missed.isPending ? (
                                            <ActivityIndicator size="small" color={T.muted} />
                                        ) : (
                                            <Text style={[typography.subheadlineEmphasized, { color: T.text }]}>Didn't get paid</Text>
                                        )}
                                    </Pressable>
                                </View>
                                <Pressable onPress={() => onDifferent(item)} disabled={busy} hitSlop={6} style={({ pressed }) => [s.linkRow, { opacity: pressed ? 0.5 : 1 }]} accessibilityRole="button">
                                    <Text style={[typography.footnoteEmphasized, { color: T.accent }]}>Different amount or date?</Text>
                                </Pressable>
                            </View>
                        );
                    })}
                </>
            ) : null}

            {/* ---------------- your pay ---------------- */}
            <Heading T={T} text={pays.length > 1 ? "YOUR PAYS" : "YOUR PAY"} />
            {pays.length === 0 ? (
                <Pressable onPress={() => onOpenPay(null)} style={({ pressed }) => [s.setupCard, card, { opacity: pressed ? 0.8 : 1 }]} accessibilityRole="button">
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
            ) : (
                <View style={[s.group, card]}>
                    {pays.map((p, i) => (
                        <Pressable key={p._id} onPress={() => onOpenPay(p)} style={({ pressed }) => [s.row, pressed ? { backgroundColor: isDark ? "#2C2C2E" : "#E5E5EA" } : null]} accessibilityRole="button">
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
                    <Pressable onPress={() => onOpenPay(null)} style={({ pressed }) => [s.row, { opacity: pressed ? 0.6 : 1 }]} accessibilityRole="button">
                        <View style={[s.sep, { backgroundColor: T.separator }]} />
                        <View style={[s.icon, { backgroundColor: "transparent" }]}>
                            <Ionicons name="add-circle" size={22} color={T.accent} />
                        </View>
                        <Text style={[typography.body, { color: T.accent, flex: 1 }]}>{activePays.length ? "Add another pay" : "Set up a pay"}</Text>
                    </Pressable>
                </View>
            )}

            {/* ---------------- coming up ---------------- */}
            {upcoming.length ? (
                <>
                    <Heading T={T} text="COMING UP" />
                    <View style={[s.group, card]}>
                        {coming.map((u, i) => {
                            const pay = u.pay ? pays.find((p) => p._id === u.pay) ?? null : null;
                            return (
                                <Pressable
                                    key={`${u._id ?? u.pay}-${u.date}`}
                                    onPress={() => (u._id ? onOpenIncome(u._id) : pay ? onOpenPay(pay) : undefined)}
                                    style={({ pressed }) => [s.row, pressed ? { backgroundColor: isDark ? "#2C2C2E" : "#E5E5EA" } : null]}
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
                                            {comingLabel(u.date, today)}
                                        </Text>
                                    </View>
                                    <Text style={[typography.body, { color: T.muted, fontVariant: ["tabular-nums"] }]}>{money(u.amount)}</Text>
                                </Pressable>
                            );
                        })}
                        {upcoming.length > 4 ? (
                            <Pressable onPress={() => setShowAllComing((v) => !v)} style={({ pressed }) => [s.row, { opacity: pressed ? 0.6 : 1 }]} accessibilityRole="button">
                                <View style={[s.sep, { backgroundColor: T.separator }]} />
                                <Text style={[typography.body, { color: T.accent, flex: 1, textAlign: "center" }]}>
                                    {showAllComing ? "Show less" : `Show all ${upcoming.length}`}
                                </Text>
                            </Pressable>
                        ) : null}
                    </View>
                </>
            ) : null}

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
    linkRow: { alignSelf: "center", paddingVertical: 2 },
    setupCard: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 14, padding: 14, marginBottom: 10 },
    setupIcon: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
    group: { borderRadius: 14, overflow: "hidden", marginBottom: 10 },
    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 11 },
    sep: { position: "absolute", top: 0, left: 60, right: 0, height: StyleSheet.hairlineWidth },
});
