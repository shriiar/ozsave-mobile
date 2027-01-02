// Who owes whom (shared costs), iOS style: one card.
//   [ You owe $X | You're owed $X (side by side when both) / All settled up ]
//   Both sides are shown, not one overall number: since balances are real pairs, what someone owes
//   you doesn't come off what you owe others, so "You owe" is what you actually have to pay.
//   [ payments waiting for you: "Ben says they paid you $10"  Reject | Accept ]
//   [ one row per person: initials, name, "owes you" / "you owe", amount ]
// Paying back is a request: the other person accepts it before the balance changes. Rows you owe
// show your request's state (waiting / not confirmed) and open the sheet to change or cancel it.
// Names only: emails are never shown. Loans have their own card under this one (src/modules/loan).
import React, { useMemo, useState } from "react";
import { RollingNumber } from "../../../../components/RollingText";
import { View, Text, StyleSheet, Pressable, Alert, ActivityIndicator } from "react-native";
import Toast from "react-native-toast-message";
import { Ionicons } from "@/src/components/Icon";
import { useTheme } from "../../../../context/ThemeContext";
import { useAuth } from "../../../../context/AuthContext";
import { typography } from "../../../../theme/typography";
import { useBalancesUpdating, useDashboardBalances } from "../../hooks/hook";
import type { BalanceRow } from "../../api";
import { SettleUpModal } from "../../../settlement/SettleUpModal";
import { useRespondToSettlement, useSettlementRequests } from "../../../settlement/hooks";
import type { SettlementRequest } from "../../../settlement/api";

type HouseMember = { _id: string; name: string; email?: string };
type House = { _id: string; name: string; members?: HouseMember[] };

/** house is optional: names come from the balances response, house members are only a fallback. */
type Props = { house?: House | null };

type Line = { userId: string; name: string; amount: number; direction: "owesYou" | "youOwe" };

function money(n: number) {
    const v = Number.isFinite(n) ? n : 0;
    return `$${v.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function initials(name: string) {
    return (
        name
            .trim()
            .split(/\s+/g)
            .filter(Boolean)
            .map((p) => p[0])
            .slice(0, 2)
            .join("")
            .toUpperCase() || "?"
    );
}

export default function DashboardBalancesCard({ house }: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const { user } = useAuth();
    const meId = (user as any)?._id;
    const { data } = useDashboardBalances();
    // A cost is saving, or the figures are reloading: keep these figures and say they're updating
    const updating = useBalancesUpdating();
    const { data: requests } = useSettlementRequests(!!meId);
    const respond = useRespondToSettlement();
    const [respondingId, setRespondingId] = useState<string | null>(null);

    // Which row the settle-up sheet is open for (null = closed): "pay" you owe them, "got" they owe you
    const [settleFor, setSettleFor] = useState<{ userId: string; name: string; amount: number; mode: "pay" | "got" } | null>(null);

    // my open request to each person, by their id
    const outgoingTo = useMemo(() => {
        const m = new Map<string, SettlementRequest>();
        (requests?.outgoing ?? []).forEach((r) => m.set(String(r.other._id), r));
        return m;
    }, [requests?.outgoing]);
    const incoming = requests?.incoming ?? [];
    // their "I paid you" waiting for me, by their id
    const incomingFrom = useMemo(() => {
        const m = new Map<string, SettlementRequest>();
        (requests?.incoming ?? []).forEach((r) => m.set(String(r.other._id), r));
        return m;
    }, [requests?.incoming]);

    const T = useMemo(
        () => ({
            card: isDark ? "#1C1C1E" : "#FFFFFF",
            text: isDark ? "#FFFFFF" : "#000000",
            muted: isDark ? "rgba(235,235,245,0.6)" : "rgba(60,60,67,0.6)",
            sep: isDark ? "rgba(84,84,88,0.6)" : "rgba(60,60,67,0.18)",
            avatarBg: isDark ? "rgba(118,118,128,0.24)" : "rgba(118,118,128,0.12)",
            avatarFg: isDark ? "rgba(235,235,245,0.85)" : "rgba(60,60,67,0.85)",
            red: isDark ? "#FF453A" : "#D70015",
            green: isDark ? "#30D158" : "#248A3D",
            accent: isDark ? "#FF9F0A" : "#FF9500",
            chip: isDark ? "rgba(118,118,128,0.24)" : "rgba(118,118,128,0.12)",
        }),
        [isDark]
    );

    const memberNames = useMemo(() => {
        const m = new Map<string, string>();
        (house?.members ?? []).forEach((x) => m.set(String(x._id), x.name));
        return m;
    }, [house?.members]);

    const lines = useMemo<Line[]>(() => {
        if (!data) return [];
        const toLine = (r: BalanceRow, direction: Line["direction"]): Line => ({
            userId: String(r.userId),
            name: (r.name || memberNames.get(String(r.userId)) || "Housemate").trim(),
            amount: Number(r.amount ?? 0),
            direction,
        });
        const byAmount = (a: Line, b: Line) => b.amount - a.amount;
        return [
            ...(data.owedToYou ?? []).map((r) => toLine(r, "owesYou")).sort(byAmount),
            ...(data.youOwe ?? []).map((r) => toLine(r, "youOwe")).sort(byAmount),
        ].filter((l) => l.amount > 0.004);
    }, [data, memberNames]);

    if (!meId) return null;

    const firstName = (n: string) => n.trim().split(/\s+/)[0] || "They";

    function answer(r: SettlementRequest, accept: boolean) {
        const who = firstName(r.other.name);
        const go = async () => {
            setRespondingId(r._id);
            try {
                await respond.mutateAsync({ id: r._id, accept });
                Toast.show({
                    type: "success",
                    text1: accept ? `Accepted ${money(r.amount)} from ${who}` : `Rejected ${who}'s payment`,
                    text2: accept ? "Your balance is updated." : `${who} can change it and send it again.`,
                    position: "top",
                    visibilityTime: 3000,
                    onPress: () => Toast.hide(),
                });
            } catch (e: any) {
                Toast.show({ type: "error", text1: "Couldn't do that", text2: e?.message, position: "top", onPress: () => Toast.hide() });
            } finally {
                setRespondingId(null);
            }
        };
        if (accept) {
            Alert.alert(`Did you get ${money(r.amount)} from ${who}?`, "Only accept once the money has reached you. Your balance updates straight away.", [
                { text: "Not yet", style: "cancel" },
                { text: "Accept", onPress: go },
            ]);
        } else {
            go();
        }
    }

    const owedToYou = Number(data?.totals?.owedToYou ?? 0);
    const youOwe = Number(data?.totals?.youOwe ?? 0);
    const settled = lines.length === 0;
    const sides = [
        ...(youOwe >= 0.005 ? [{ key: "owe", label: "You owe", value: youOwe, color: T.red }] : []),
        ...(owedToYou >= 0.005 ? [{ key: "owed", label: "You're owed", value: owedToYou, color: T.green }] : []),
    ];
    const both = sides.length === 2;

    return (
        <View style={[styles.card, { backgroundColor: T.card }]}>
            <View style={styles.hero}>
                {settled ? (
                    <View style={styles.settledRow}>
                        <Ionicons name="checkmark-circle" size={26} color={T.green} />
                        <View style={{ flex: 1 }}>
                            <Text style={[typography.headline, { color: T.text }]}>All settled up</Text>
                            <Text style={[typography.footnote, { color: T.muted }]}>
                                {updating ? "Updating…" : "You don't owe anyone, and no one owes you."}
                            </Text>
                        </View>
                    </View>
                ) : (
                    <>
                        <View style={styles.sides}>
                            {sides.map((side, i) => (
                                <React.Fragment key={side.key}>
                                    {i > 0 ? <View style={[styles.sideSep, { backgroundColor: T.sep }]} /> : null}
                                    <View style={[styles.side, both && (i > 0 ? styles.sideRight : styles.sideLeft)]}>
                                        <Text style={[typography.footnote, { color: T.muted }]}>{side.label}</Text>
                                        <View style={{ marginTop: 1 }}>
                                            <RollingNumber
                                                value={side.value}
                                                text={money(side.value)}
                                                height={both ? 30 : 34}
                                                style={[styles.heroValue, both && styles.heroValueHalf, { color: side.color, marginTop: 0 }]}
                                            />
                                        </View>
                                    </View>
                                </React.Fragment>
                            ))}
                        </View>
                        {updating ? <Text style={[typography.footnote, { color: T.muted }]}>Updating…</Text> : null}
                    </>
                )}
            </View>

            {incoming.map((r) => {
                const who = firstName(r.other.name);
                const busy = respondingId === r._id;
                return (
                    <View key={`req-${r._id}`}>
                        <View style={[styles.sep, { backgroundColor: T.sep }]} />
                        <View style={styles.reqRow}>
                            <View style={[styles.avatar, { backgroundColor: T.avatarBg }]}>
                                <Text style={[typography.footnoteEmphasized, { color: T.avatarFg }]}>{initials(r.other.name)}</Text>
                            </View>
                            <View style={{ flex: 1, minWidth: 0 }}>
                                <Text style={[typography.body, { color: T.text }]} numberOfLines={2}>
                                    {who} says they paid you <Text style={{ fontWeight: "600" }}>{money(r.amount)}</Text>
                                </Text>
                                {r.note ? (
                                    <Text style={[typography.footnote, { color: T.muted }]} numberOfLines={1}>“{r.note}”</Text>
                                ) : null}
                                <View style={styles.reqButtons}>
                                    {busy ? (
                                        <ActivityIndicator />
                                    ) : (
                                        <>
                                            <Pressable
                                                onPress={() => answer(r, false)}
                                                style={({ pressed }) => [styles.pill, { backgroundColor: T.chip, opacity: pressed ? 0.6 : 1 }]}
                                            >
                                                <Text style={[typography.subheadlineEmphasized, { color: T.text }]}>Reject</Text>
                                            </Pressable>
                                            <Pressable
                                                onPress={() => answer(r, true)}
                                                style={({ pressed }) => [styles.pill, { backgroundColor: T.accent, opacity: pressed ? 0.8 : 1 }]}
                                            >
                                                <Text style={[typography.subheadlineEmphasized, { color: "#fff" }]}>Accept</Text>
                                            </Pressable>
                                        </>
                                    )}
                                </View>
                            </View>
                        </View>
                    </View>
                );
            })}

            {lines.map((l, i) => {
                const owesYou = l.direction === "owesYou";
                // You owe them: you say you paid them back (they confirm it). They owe you: you record what they
                // paid you, which counts straight away.
                const canSettle = l.amount > 0.004;
                const mine = !owesYou ? outgoingTo.get(l.userId) : undefined;
                const subtitle = owesYou
                    ? incomingFrom.has(l.userId)
                        ? "owes you · says they paid"
                        : "owes you · tap if they paid you"
                    : mine?.status === "rejected"
                      ? `${money(mine.amount)} not confirmed · tap to change`
                      : mine
                        ? `waiting for ${firstName(l.name)} to confirm ${money(mine.amount)}`
                        : "you owe · tap to settle";
                return (
                    <View key={`${l.direction}-${l.userId}`}>
                        <View style={[i === 0 ? styles.sep : styles.insetSep, { backgroundColor: T.sep }]} />
                        <Pressable
                            onPress={canSettle ? () => setSettleFor({ userId: l.userId, name: l.name, amount: l.amount, mode: owesYou ? "got" : "pay" }) : undefined}
                            disabled={!canSettle}
                            style={({ pressed }) => [styles.row, { opacity: pressed && canSettle ? 0.6 : 1 }]}
                        >
                            <View style={[styles.avatar, { backgroundColor: T.avatarBg }]}>
                                <Text style={[typography.footnoteEmphasized, { color: T.avatarFg }]}>{initials(l.name)}</Text>
                            </View>
                            <View style={{ flex: 1, minWidth: 0 }}>
                                <Text style={[typography.body, { color: T.text }]} numberOfLines={1}>
                                    {l.name}
                                </Text>
                                <Text
                                    style={[typography.footnote, { color: mine?.status === "rejected" ? T.red : T.muted }]}
                                    numberOfLines={1}
                                >
                                    {subtitle}
                                </Text>
                            </View>
                            <Text style={[typography.body, styles.num, { color: owesYou ? T.green : T.red }]}>{money(l.amount)}</Text>
                            {canSettle ? <Ionicons name="chevron-forward" size={16} color={T.muted} style={{ marginLeft: 2 }} /> : null}
                        </Pressable>
                    </View>
                );
            })}

            <SettleUpModal
                open={!!settleFor}
                onClose={() => setSettleFor(null)}
                mode={settleFor?.mode ?? "pay"}
                person={settleFor ? { userId: settleFor.userId, name: settleFor.name } : null}
                owed={settleFor?.amount ?? 0}
                request={settleFor?.mode === "pay" ? outgoingTo.get(settleFor.userId) ?? null : null}
                incoming={settleFor?.mode === "got" ? incomingFrom.get(settleFor.userId) ?? null : null}
            />
        </View>
    );
}

const AVATAR = 32;

const styles = StyleSheet.create({
    card: { borderRadius: 16, paddingHorizontal: 16, overflow: "hidden" },
    hero: { paddingVertical: 14 },
    heroValue: { fontSize: 28, lineHeight: 34, fontWeight: "700", fontVariant: ["tabular-nums"], marginTop: 1 },
    heroValueHalf: { fontSize: 24, lineHeight: 30 },
    sides: { flexDirection: "row", alignItems: "stretch" },
    side: { flex: 1, minWidth: 0 },
    sideLeft: { paddingRight: 14 },
    sideRight: { paddingLeft: 14 },
    sideSep: { width: StyleSheet.hairlineWidth },
    settledRow: { flexDirection: "row", alignItems: "center", gap: 12 },

    sep: { height: StyleSheet.hairlineWidth },
    insetSep: { height: StyleSheet.hairlineWidth, marginLeft: AVATAR + 12 },

    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
    avatar: { width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, alignItems: "center", justifyContent: "center" },
    num: { fontVariant: ["tabular-nums"] },

    reqRow: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 12 },
    reqButtons: { flexDirection: "row", gap: 8, marginTop: 10, minHeight: 34, alignItems: "center" },
    pill: { paddingHorizontal: 18, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
});
