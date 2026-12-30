// src/modules/loan/LoanSheet.tsx
// One loan, opened from its row on the Loans card. The same sheet for both people:
//   [ You lent Cara $1,000 · $700 · left · $300 paid back · by 1 Mar · ███░░ ]
//   PAYMENTS  each with who added it; tap one you can change (yours, or any on a loan you added)
//   Add a payment                     (while money is left)
//   Change loan / Delete loan         (you added it)
//   Tell Cara it's wrong              (Cara added it: a message, nothing changes)
// Nothing here changes who owes whom, spending or goals.
import React, { useState } from "react";
import { ActivityIndicator, Alert, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Toast from "react-native-toast-message";
import { Ionicons } from "@/src/components/Icon";
import { confirmSheet } from "@/src/lib/confirmSheet";
import { tapSuccess } from "@/src/lib/haptics";
import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { SectionHeader, Separator, costFormStyles as styles, useTokens } from "../cost/AddCostModal";
import { SheetHeader } from "../income/AddIncomeModal";
import { useHeldWhileClosing } from "../../lib/useHeldWhileClosing";
import { createToastConfig } from "@/src/components/toastConfig";
import { loanErrorText, noAnswer, useLoanAction } from "./hooks";
import type { Loan, Payback } from "./api";
import { firstName, fromHouseText, isMine, isOpen, loanTitle, money, moneyShort, nameOf, shortDate } from "./format";
import { AddLoanModal } from "./AddLoanModal";
import { PaymentModal } from "./PaymentModal";

type Member = { _id: string; name: string };

export function LoanSheet({ loan: live, housemates, onClose }: { loan: Loan | null; housemates: Member[]; onClose: () => void }) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const open = !!live;
    // Keeps showing the loan while the sheet slides away (it may have just been deleted)
    const loan = useHeldWhileClosing(open, live);
    const action = useLoanAction();
    const [busy, setBusy] = useState<string | null>(null);
    const [editOpen, setEditOpen] = useState(false);
    /** the payment sheet: undefined = closed, null = a new payment, else the payment to change */
    const [paymentFor, setPaymentFor] = useState<Payback | null | undefined>(undefined);

    if (!loan) return null;
    const l = loan;
    const lending = l.role === "lender";
    const who = nameOf(l);
    const mine = isMine(l);
    const active = isOpen(l);
    const green = isDark ? "#30D158" : "#248A3D";

    async function act(key: string, run: () => Promise<unknown>, done: { text1: string; text2?: string }) {
        setBusy(key);
        try {
            await run();
            tapSuccess();
            Toast.show({ type: "success", ...done, position: "top", visibilityTime: 3000, onPress: () => Toast.hide() });
            return true;
        } catch (e: any) {
            Toast.show({
                type: "error",
                text1: noAnswer(e) ? "No internet" : "Couldn't do that",
                text2: loanErrorText(e, "nothing was changed"),
                position: "top",
                visibilityTime: 5000,
                onPress: () => Toast.hide(),
            });
            return false;
        } finally {
            setBusy(null);
        }
    }

    function deleteLoan() {
        confirmSheet({
            title: "Delete this loan?",
            message: l.outside ? "It's gone for good, with its payments." : `It's gone for ${who} too, and ${who} gets a notification.`,
            confirmText: "Delete loan",
            cancelText: "Keep it",
            onConfirm: async () => {
                if (await act("delete", () => action.mutateAsync({ kind: "remove", id: l._id }), { text1: "Loan deleted" })) onClose();
            },
        });
    }

    function tellWrong() {
        const send = (message?: string) =>
            act("wrong", () => action.mutateAsync({ kind: "wrong", id: l._id, message: message?.trim() || undefined }), {
                text1: `Sent to ${who}`,
                text2: `${who} added this loan, so ${who} can change it.`,
            });
        const title = `Tell ${who} it's wrong?`;
        const body = `${who} gets a message. Nothing on the loan changes until ${who} fixes it.`;
        if (Platform.OS === "ios") {
            Alert.prompt(
                title,
                `${body} Say what's wrong (optional).`,
                [
                    { text: "Cancel", style: "cancel" },
                    { text: "Send", onPress: (text?: string) => send(text) },
                ],
                "plain-text",
                "",
                "default"
            );
        } else {
            Alert.alert(title, body, [
                { text: "Cancel", style: "cancel" },
                { text: "Send", onPress: () => send() },
            ]);
        }
    }

    // The big figure: what's left while money is owed, else the whole amount
    const heroValue = active ? l.left : l.amount;
    const heroColor = active ? (lending ? green : T.danger) : T.text;
    const under = active
        ? [lending ? "left" : "left to pay back", l.paidCents > 0 ? `${moneyShort(l.paid)} paid back` : null, l.dueDate ? `by ${shortDate(l.dueDate)}` : null]
              .filter(Boolean)
              .join(" · ")
        : l.status === "forgiven" && l.forgivenCents > 0
          ? `Paid back · the last ${moneyShort(l.forgiven)} was let go`
          : "Paid back in full";
    const share = l.amountCents > 0 ? Math.min(1, (l.paidCents + l.forgivenCents) / l.amountCents) : 0;
    const noteLine = [
        l.note ? `“${l.note}”` : null,
        l.leftover ? `${fromHouseText(l)}, ${shortDate(l.createdAt)}` : `${lending ? "lent" : "borrowed"} ${shortDate(l.createdAt)}`,
    ]
        .filter(Boolean)
        .join(" · ");
    const paymentsNote = l.outside
        ? `Only you see this loan, so you record every payment.`
        : mine
          ? "You added this loan, so you can fix or delete any payment."
          : `You can change or delete your own payments. ${who}'s are locked.`;
    const privacy = l.fromHouse
        ? `Only you see this loan. ${l.leftover ? `It's what was still owed in “who owes whom” when one of you left ${l.fromHouse}` : `It came from ${l.fromHouse}`}, so you and ${who} each have your own copy.`
        : l.outside
        ? `Only you see this loan. ${who} isn't in the app.`
        : `Only you and ${who} see this loan. It doesn't change who owes whom, spending or goals.${mine ? "" : ` ${who} added it, so only ${who} can change or delete it.`}`;

    return (
        <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
            <View style={[styles.modal, { backgroundColor: T.page }]}>
                <SheetHeader title={l.leftover ? (lending ? `${who} owes you` : `You owe ${who}`) : lending ? `Loan to ${who}` : `Loan from ${who}`} onClose={onClose} saving={false} isDark={isDark} T={T} />
                <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body}>
                    {/* What's left */}
                    <View style={[styles.card, local.hero, { backgroundColor: T.card }]}>
                        <Text style={[typography.subheadline, { color: T.muted }]}>{loanTitle(l)}</Text>
                        <Text style={[local.heroValue, { color: heroColor }]}>{money(heroValue)}</Text>
                        <Text style={[typography.subheadline, { color: T.muted }]}>{under}</Text>
                        <View style={[local.bar, { backgroundColor: T.chip }]}>
                            <View style={[local.barFill, { width: `${share * 100}%`, backgroundColor: active ? heroColor : green }]} />
                        </View>
                        <Text style={[typography.footnote, { color: T.muted }]}>{noteLine}</Text>
                    </View>

                    {/* Payments, each with who added it */}
                    <SectionHeader title="PAYMENTS" T={T} />
                    <View style={[styles.card, { backgroundColor: T.card }]}>
                        {l.paybacks.length ? (
                            l.paybacks.map((p, i) => {
                                const canChange = p.canChange ?? p.byMe;
                                const by = p.byMe ? "Added by you" : `Added by ${firstName(p.byName || l.other.name)}`;
                                return (
                                    <View key={p._id}>
                                        {i > 0 ? <Separator T={T} /> : null}
                                        <Pressable
                                            onPress={canChange ? () => setPaymentFor(p) : undefined}
                                            disabled={!canChange}
                                            style={({ pressed }) => [styles.row, { opacity: pressed && canChange ? 0.6 : 1 }]}
                                            accessibilityRole={canChange ? "button" : undefined}
                                            accessibilityLabel={`${money(p.amount)}, ${p.note ?? "payment"}, ${by}, ${shortDate(p.date)}${canChange ? "" : ", locked"}`}
                                        >
                                            <View style={{ flex: 1, minWidth: 0 }}>
                                                <Text style={[typography.body, { color: T.text }]} numberOfLines={1}>
                                                    {p.note || "Payment"}
                                                </Text>
                                                <Text style={[typography.footnote, { color: T.muted }]} numberOfLines={1}>
                                                    {by} · {shortDate(p.date)}
                                                </Text>
                                            </View>
                                            <Text style={[typography.body, local.num, { color: T.text }]}>{moneyShort(p.amount)}</Text>
                                            {canChange ? (
                                                <Ionicons name="chevron-forward" size={16} color={T.muted} />
                                            ) : (
                                                <Ionicons name="lock-closed" size={13} color={T.placeholder} />
                                            )}
                                        </Pressable>
                                    </View>
                                );
                            })
                        ) : (
                            <View style={styles.row}>
                                <Text style={[typography.body, { color: T.muted }]}>No payments yet</Text>
                            </View>
                        )}
                    </View>
                    <Text style={[typography.footnote, local.footnote, { color: T.muted }]}>{paymentsNote}</Text>

                    <View style={local.buttons}>
                        {active ? (
                            <Pressable
                                onPress={() => setPaymentFor(null)}
                                disabled={!!busy}
                                style={({ pressed }) => [local.big, { backgroundColor: T.accent, opacity: pressed ? 0.85 : 1 }]}
                                accessibilityRole="button"
                            >
                                <Text style={[typography.bodyEmphasized, { color: "#fff" }]}>Add a payment</Text>
                            </Pressable>
                        ) : null}
                        {mine ? (
                            <>
                                <Pressable
                                    onPress={() => setEditOpen(true)}
                                    disabled={!!busy}
                                    style={({ pressed }) => [local.big, { backgroundColor: T.card, opacity: pressed ? 0.7 : 1 }]}
                                    accessibilityRole="button"
                                >
                                    <Text style={[typography.bodyEmphasized, { color: T.accent }]}>Change loan</Text>
                                </Pressable>
                                <Pressable
                                    onPress={deleteLoan}
                                    disabled={!!busy}
                                    style={({ pressed }) => [local.big, { backgroundColor: T.card, opacity: pressed ? 0.7 : 1 }]}
                                    accessibilityRole="button"
                                >
                                    {busy === "delete" ? <ActivityIndicator /> : <Text style={[typography.bodyEmphasized, { color: T.danger }]}>Delete loan</Text>}
                                </Pressable>
                            </>
                        ) : (
                            <Pressable
                                onPress={tellWrong}
                                disabled={!!busy}
                                style={({ pressed }) => [local.big, { backgroundColor: T.card, opacity: pressed ? 0.7 : 1 }]}
                                accessibilityRole="button"
                            >
                                {busy === "wrong" ? <ActivityIndicator /> : <Text style={[typography.bodyEmphasized, { color: T.accent }]}>Tell {who} it's wrong</Text>}
                            </Pressable>
                        )}
                    </View>

                    <View style={[styles.card, local.privacy, { backgroundColor: T.card }]}>
                        <Ionicons name="lock-closed-outline" size={16} color={T.muted} />
                        <Text style={[typography.footnote, { color: T.muted, flex: 1 }]}>{privacy}</Text>
                    </View>
                </ScrollView>
            </View>
            {mine ? <AddLoanModal open={editOpen} onClose={() => setEditOpen(false)} housemates={housemates} loan={l} /> : null}
            <PaymentModal open={paymentFor !== undefined} onClose={() => setPaymentFor(undefined)} loan={l} payment={paymentFor ?? null} />
            {/* Banners show over this sheet while it's open (the app's own banner sits under it) */}
            <Toast config={createToastConfig(resolvedTheme)} topOffset={12} />
        </Modal>
    );
}

const local = StyleSheet.create({
    hero: { paddingVertical: 18, paddingHorizontal: 16, gap: 2, alignItems: "center" },
    heroValue: { fontSize: 44, lineHeight: 52, fontWeight: "700", fontVariant: ["tabular-nums"] },
    bar: { height: 6, borderRadius: 3, overflow: "hidden", marginTop: 12, marginBottom: 8, alignSelf: "stretch" },
    barFill: { height: 6, borderRadius: 3 },
    num: { fontVariant: ["tabular-nums"] },
    footnote: { marginTop: -6, marginHorizontal: 16 },
    buttons: { gap: 10, marginTop: 14 },
    big: { height: 50, borderRadius: 14, alignItems: "center", justifyContent: "center" },
    privacy: { flexDirection: "row", alignItems: "flex-start", gap: 10, padding: 14, marginTop: 8 },
});
