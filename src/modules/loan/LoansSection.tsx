// src/modules/loan/LoansSection.tsx
// The Loans part at the bottom of the Dashboard Balances card:
//   LOANS                         Kept apart from your balance
//   [ Ava says they lent you $1,000   Not right | Yes, that's right ]   (the borrower, to confirm)
//   [ CT  Cara owes you  · $300 paid back of $1,000 · by 1 Mar   $700.00 › ]
//   [ + Lend money ]
// Tapping a row opens the loan's sheet. Nothing here changes the balance above it.
// A server without loans yet: nothing shows.
import React, { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import Toast from "react-native-toast-message";
import { Ionicons } from "@/src/components/Icon";
import { tapSuccess } from "@/src/lib/haptics";
import { useScreenActive } from "@/src/hooks/useScreenActive";
import { typography } from "../../theme/typography";
import { loanKeys, useLoanAction, useLoans } from "./hooks";
import type { Loan } from "./api";
import { firstName, initials, isOpen, money, rowText, shortDate } from "./format";
import { LendMoneyModal } from "./LendMoneyModal";
import { LoanSheet } from "./LoanSheet";

export type CardTokens = {
    text: string;
    muted: string;
    sep: string;
    avatarBg: string;
    avatarFg: string;
    red: string;
    green: string;
    accent: string;
    chip: string;
};

type Member = { _id: string; name: string };

const ORDER: Record<Loan["status"], number> = { active: 0, declined: 1, waiting: 2, repaid: 3, forgiven: 3 };

export function LoansSection({ meId, members, T }: { meId: string; members: Member[]; T: CardTokens }) {
    // On screen (Dashboard showing, app open): keep the loans fresh, and re-read them on coming back
    const { isActiveScreen } = useScreenActive();
    const { data, refetch } = useLoans(!!meId, isActiveScreen);
    useEffect(() => {
        if (isActiveScreen && meId) refetch();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isActiveScreen]);
    const action = useLoanAction();
    const queryClient = useQueryClient();
    const [busyId, setBusyId] = useState<string | null>(null);
    const [openId, setOpenId] = useState<string | null>(null);
    const [lendOpen, setLendOpen] = useState(false);

    const housemates = useMemo(() => members.filter((m) => String(m._id) !== String(meId)), [members, meId]);

    // Loans the borrower still has to confirm get their own box at the top
    const toConfirm = useMemo(() => (data?.borrowed ?? []).filter((l) => l.status === "waiting"), [data?.borrowed]);
    const rows = useMemo(() => {
        const all = [...(data?.lent ?? []), ...(data?.borrowed ?? []).filter((l) => l.status !== "waiting")];
        return all.sort((a, b) => ORDER[a.status] - ORDER[b.status] || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }, [data]);
    const open = useMemo(() => [...(data?.lent ?? []), ...(data?.borrowed ?? [])].find((l) => l._id === openId) ?? null, [data, openId]);

    // No loans on this server yet (or not loaded): nothing at all
    if (!data) return null;
    // Nothing to show and nobody to lend to
    if (!rows.length && !toConfirm.length && !housemates.length) return null;

    async function answer(l: Loan, yes: boolean) {
        const who = firstName(l.other.name);
        setBusyId(l._id);
        try {
            await action.mutateAsync({ kind: yes ? "confirm" : "decline", id: l._id });
            if (yes) tapSuccess();
            Toast.show({
                type: "success",
                text1: yes ? `You owe ${who} ${money(l.amount)}` : `Sent back to ${who}`,
                text2: yes ? "It's under Loans. Your balance and goals don't change." : `${who} can change it and send it again.`,
                position: "top",
                visibilityTime: 3000,
                onPress: () => Toast.hide(),
            });
        } catch (e: any) {
            Toast.show({ type: "error", text1: "Couldn't do that", text2: e?.message, position: "top", onPress: () => Toast.hide() });
        } finally {
            setBusyId(null);
        }
    }

    function notRight(l: Loan) {
        const who = firstName(l.other.name);
        Alert.alert(`Tell ${who} it's not right?`, `${who} can change the amount and send it again, or cancel it.`, [
            { text: "Back", style: "cancel" },
            { text: "Not right", style: "destructive", onPress: () => answer(l, false) },
        ]);
    }

    return (
        <View>
            <View style={[styles.sep, { backgroundColor: T.sep }]} />
            <View style={styles.header}>
                <Text style={[styles.headerTitle, { color: T.muted }]}>LOANS</Text>
                <Text style={[typography.caption1, { color: T.muted }]}>Kept apart from your balance</Text>
            </View>

            {toConfirm.map((l) => {
                const busy = busyId === l._id;
                const details = [l.note ? `“${l.note}”` : null, l.dueDate ? `pay back by ${shortDate(l.dueDate)}` : null].filter(Boolean).join(" · ");
                return (
                    <View key={`confirm-${l._id}`} style={[styles.confirm, { backgroundColor: "rgba(255,159,10,0.12)" }]}>
                        <View style={styles.confirmTop}>
                            <View style={[styles.avatar, { backgroundColor: T.avatarBg }]}>
                                <Text style={[typography.footnoteEmphasized, { color: T.avatarFg }]}>{initials(l.other.name)}</Text>
                            </View>
                            <View style={{ flex: 1, minWidth: 0 }}>
                                <Text style={[typography.body, { color: T.text }]}>
                                    {firstName(l.other.name)} says they lent you <Text style={{ fontWeight: "600" }}>{money(l.amount)}</Text>
                                </Text>
                                {details ? (
                                    <Text style={[typography.footnote, { color: T.muted }]} numberOfLines={2}>
                                        {details}
                                    </Text>
                                ) : null}
                            </View>
                        </View>
                        <View style={styles.confirmButtons}>
                            {busy ? (
                                <ActivityIndicator />
                            ) : (
                                <>
                                    <Pressable onPress={() => notRight(l)} style={({ pressed }) => [styles.pill, { backgroundColor: T.chip, opacity: pressed ? 0.6 : 1 }]}>
                                        <Text style={[typography.subheadlineEmphasized, { color: T.text }]}>Not right</Text>
                                    </Pressable>
                                    <Pressable onPress={() => answer(l, true)} style={({ pressed }) => [styles.pill, { backgroundColor: T.accent, opacity: pressed ? 0.8 : 1 }]}>
                                        <Text style={[typography.subheadlineEmphasized, { color: "#fff" }]}>Yes, that's right</Text>
                                    </Pressable>
                                </>
                            )}
                        </View>
                    </View>
                );
            })}

            {rows.map((l, i) => {
                const t = rowText(l);
                const closed = !isOpen(l);
                const subColor = t.tone === "accent" ? T.accent : t.tone === "danger" ? T.red : T.muted;
                const amountColor = t.amountTone === "green" ? T.green : t.amountTone === "red" ? T.red : T.muted;
                return (
                    <View key={l._id}>
                        {i > 0 || toConfirm.length ? <View style={[styles.insetSep, { backgroundColor: T.sep }]} /> : null}
                        <Pressable
                            onPress={() => {
                                setOpenId(l._id);
                                // The other person may have just done something: show it
                                queryClient.invalidateQueries({ queryKey: loanKeys.list });
                            }}
                            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : closed ? 0.7 : 1 }]}
                            accessibilityRole="button"
                            accessibilityLabel={`${t.title}, ${money(t.amount)}, ${t.subtitle}`}
                        >
                            <View style={[styles.avatar, { backgroundColor: T.avatarBg }]}>
                                {closed ? (
                                    <Ionicons name="checkmark" size={16} color={T.avatarFg} />
                                ) : (
                                    <Text style={[typography.footnoteEmphasized, { color: T.avatarFg }]}>{initials(l.other.name)}</Text>
                                )}
                            </View>
                            <View style={{ flex: 1, minWidth: 0 }}>
                                <Text style={[typography.body, { color: T.text }]} numberOfLines={1}>
                                    {t.title}
                                </Text>
                                <Text style={[typography.footnote, { color: subColor }]} numberOfLines={2}>
                                    {t.subtitle}
                                </Text>
                            </View>
                            <Text style={[typography.body, styles.num, { color: amountColor }]}>{money(t.amount)}</Text>
                            <Ionicons name="chevron-forward" size={16} color={T.muted} style={{ marginLeft: 2 }} />
                        </Pressable>
                    </View>
                );
            })}

            {!rows.length && !toConfirm.length ? (
                <Text style={[typography.footnote, styles.empty, { color: T.muted }]}>Lent a housemate money? Keep track of it here, without it changing who owes who.</Text>
            ) : null}

            {housemates.length ? (
                <>
                    <View style={[styles.sep, { backgroundColor: T.sep }]} />
                    <Pressable onPress={() => setLendOpen(true)} style={({ pressed }) => [styles.lend, { opacity: pressed ? 0.6 : 1 }]} accessibilityRole="button">
                        <Ionicons name="add" size={20} color={T.accent} />
                        <Text style={[typography.bodyEmphasized, { color: T.accent }]}>Lend money</Text>
                    </Pressable>
                </>
            ) : null}

            <LendMoneyModal open={lendOpen} onClose={() => setLendOpen(false)} housemates={housemates} loan={null} />
            <LoanSheet loan={open} housemates={housemates} onClose={() => setOpenId(null)} />
        </View>
    );
}

const AVATAR = 32;

const styles = StyleSheet.create({
    // Same as the card's own lines above it
    sep: { height: StyleSheet.hairlineWidth },
    insetSep: { height: StyleSheet.hairlineWidth, marginLeft: AVATAR + 12 },
    header: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingTop: 14, paddingBottom: 4, gap: 8 },
    headerTitle: { ...typography.caption1, fontWeight: "600", letterSpacing: 0.4 },
    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
    avatar: { width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, alignItems: "center", justifyContent: "center" },
    num: { fontVariant: ["tabular-nums"] },
    confirm: { marginHorizontal: -16, paddingHorizontal: 16, paddingVertical: 12, marginTop: 6 },
    confirmTop: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
    confirmButtons: { flexDirection: "row", gap: 8, marginTop: 10, marginLeft: AVATAR + 12, minHeight: 34, alignItems: "center" },
    pill: { paddingHorizontal: 18, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
    empty: { paddingTop: 2, paddingBottom: 10 },
    lend: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 48 },
});
