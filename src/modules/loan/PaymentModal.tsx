// src/modules/loan/PaymentModal.tsx
// A payment on a loan: "Add a payment" (counts straight away) or "Change payment" (one you added, or
// any payment on a loan you added), with Delete payment. The amount first (big, its digits roll), a note
// and the day it was paid. Never more than what's left: "That's more than the $100 left."
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Toast from "react-native-toast-message";
import { KeyboardDoneBar } from "@/src/components/KeyboardDoneBar";
import { Ionicons } from "@/src/components/Icon";
import { confirmSheet } from "@/src/lib/confirmSheet";
import { tapSuccess } from "@/src/lib/haptics";
import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { RollingNumber } from "../../components/RollingText";
import { DateRow, FieldError, SectionHeader, costFormStyles as styles, useTokens, ymdToday } from "../cost/AddCostModal";
import { ErrorCard, SheetHeader, cleanAmount } from "../income/AddIncomeModal";
import { addDaysYmd } from "../goals/GoalModal";
import { loanErrorText, useLoanAction } from "./hooks";
import type { Loan, Payback } from "./api";
import { money, moneyShort, nameOf } from "./format";

const DONE_BAR = "done-bar-PaymentModal";
const AMOUNT_LINE = 70;

/** The day (on this phone) a payment's time falls on */
function dayOf(iso: string) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return ymdToday();
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

type Props = {
    open: boolean;
    onClose: () => void;
    loan: Loan | null;
    /** null = a new payment; else the payment to change */
    payment: Payback | null;
};

export function PaymentModal({ open, onClose, loan, payment }: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const action = useLoanAction();
    const insets = useSafeAreaInsets();
    const amountRef = useRef<TextInput>(null);

    const [amount, setAmount] = useState("");
    const [note, setNote] = useState("");
    const [day, setDay] = useState(ymdToday());
    const [amountError, setAmountError] = useState<string | undefined>();
    const [error, setError] = useState<string | null>(null);
    const [deleting, setDeleting] = useState(false);
    /** What a new payment's amount is while the box is empty: what's left. Typing starts fresh. */
    const [prefill, setPrefill] = useState("");

    useEffect(() => {
        if (!open || !loan) return;
        // A new payment starts at what's left (often it's paid back in one go). The box stays empty and shows it,
        // so the first key press starts a new amount instead of adding digits to it. Changing a payment edits
        // its amount like the other edit sheets (backspace, then type).
        setPrefill(payment ? "" : String(Math.round(loan.left * 100) / 100));
        setAmount(payment ? String(payment.amount) : "");
        setNote(payment?.note ?? "");
        setDay(payment ? dayOf(payment.date) : ymdToday());
        setAmountError(undefined);
        setError(null);
        setDeleting(false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const typed = amount === "" ? prefill : amount;
    const parsed = useMemo(() => Number(typed), [typed]);
    if (!loan) return null;
    const l = loan;

    const saving = action.isPending;
    const who = nameOf(l);
    const lending = l.role === "lender";
    /** what this payment can be at most: what's left, plus itself when changing it */
    const roomCents = l.leftCents + (payment?.amountCents ?? 0);
    const cents = Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
    const leftAfter = Math.max(0, roomCents - cents);
    const tooMuch = cents > roomCents;
    const ready = cents > 0 && !tooMuch;

    async function save() {
        if (saving) return;
        if (!Number.isFinite(parsed) || cents <= 0) return setAmountError("Enter an amount greater than $0.");
        if (tooMuch) return setAmountError(`That's more than the ${money(roomCents / 100)} left.`);
        const amt = cents / 100;
        try {
            if (payment) {
                const dayChanged = day !== dayOf(payment.date);
                await action.mutateAsync({
                    kind: "editPayment",
                    id: l._id,
                    paymentId: payment._id,
                    payload: { amount: amt, notes: note.trim(), ...(dayChanged ? { date: day } : {}) },
                });
            } else {
                await action.mutateAsync({ kind: "addPayment", id: l._id, payload: { amount: amt, notes: note.trim() || undefined, date: day } });
            }
            tapSuccess();
            Toast.show({
                type: "success",
                text1: leftAfter === 0 ? "Paid back in full" : payment ? "Payment changed" : `${money(amt)} payment added`,
                text2: leftAfter === 0 ? undefined : `${money(leftAfter / 100)} left of ${money(l.amount)}.`,
                position: "top",
                visibilityTime: 3000,
                onPress: () => Toast.hide(),
            });
            onClose();
        } catch (e: any) {
            setError(loanErrorText(e, payment ? "your change wasn't saved" : "the payment wasn't added"));
        }
    }

    function remove() {
        if (!payment) return;
        const p = payment;
        confirmSheet({
            title: `Delete this ${money(p.amount)} payment?`,
            message: `${money((l.leftCents + p.amountCents) / 100)} will be left to pay back.`,
            confirmText: "Delete payment",
            onConfirm: async () => {
                setDeleting(true);
                try {
                    await action.mutateAsync({ kind: "deletePayment", id: l._id, paymentId: p._id });
                    tapSuccess();
                    Toast.show({ type: "success", text1: "Payment deleted", position: "top", visibilityTime: 2500, onPress: () => Toast.hide() });
                    onClose();
                } catch (e: any) {
                    setError(loanErrorText(e, "the payment wasn't deleted"));
                } finally {
                    setDeleting(false);
                }
            },
        });
    }

    const busy = saving || deleting;
    const shown = Number.isFinite(parsed) && parsed > 0 ? `$${typed}` : "$0";
    const after = tooMuch
        ? `That's more than the ${money(roomCents / 100)} left.`
        : cents <= 0
          ? `${money(roomCents / 100)} left of ${money(l.amount)}.`
          : leftAfter === 0
            ? `That pays it back in full.`
            : `${money(leftAfter / 100)} left of ${money(l.amount)} after this${payment ? " change" : ""}.`;
    const told = l.outside ? "Only you see this loan." : `${who} gets a notification.`;
    const buttonLabel = payment ? "Save" : ready ? `Add ${moneyShort(cents / 100)} payment` : "Add a payment";

    return (
        <Modal visible={open} animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal={!busy} onRequestClose={busy ? () => {} : onClose}>
            <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
                <View style={[styles.modal, { backgroundColor: T.page }]}>
                    <SheetHeader title={payment ? "Change payment" : "Add a payment"} onClose={onClose} saving={busy} isDark={isDark} T={T} />

                    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                        <Text style={[typography.footnote, { color: T.muted, textAlign: "center", marginTop: 6 }]}>
                            {lending ? `${who} paid you back` : `You paid ${who} back`}
                        </Text>
                        <Pressable onPress={() => amountRef.current?.focus()} style={local.amountBox} accessibilityLabel={`Amount, ${shown}`}>
                            <RollingNumber
                                value={Number.isFinite(parsed) ? parsed : 0}
                                text={shown}
                                height={AMOUNT_LINE}
                                style={[local.amountText, { color: shown === "$0" ? T.placeholder : tooMuch ? T.danger : T.text }]}
                            />
                            <TextInput
                                ref={amountRef}
                                value={amount}
                                onChangeText={(v) => {
                                    setAmount(cleanAmount(v));
                                    setAmountError(undefined);
                                }}
                                keyboardType="decimal-pad"
                                inputAccessoryViewID={DONE_BAR}
                                editable={!busy}
                                autoFocus={!payment}
                                caretHidden
                                // Taps go to the box around it, which focuses it: a tap on the hidden text would move
                                // the hidden cursor, so backspace did nothing and digits went in front
                                pointerEvents="none"
                                style={local.amountInput}
                                accessibilityLabel="Amount"
                            />
                        </Pressable>
                        <FieldError message={amountError} T={T} />
                        <Text style={[typography.footnote, { color: tooMuch ? T.danger : T.muted, textAlign: "center", marginHorizontal: 16 }]}>{after}</Text>

                        <View style={[styles.card, { backgroundColor: T.card, marginTop: 8 }]}>
                            <TextInput
                                value={note}
                                onChangeText={setNote}
                                placeholder="Note, like Cash (optional)"
                                placeholderTextColor={T.placeholder}
                                editable={!busy}
                                maxLength={200}
                                style={[typography.body, local.note, { color: T.text }]}
                                accessibilityLabel="Note"
                            />
                        </View>

                        <SectionHeader title="DATE" T={T} />
                        <View style={[styles.card, { backgroundColor: T.card }]}>
                            <DateRow
                                label="Paid on"
                                valueYmd={day}
                                onChangeYmd={setDay}
                                minimumYmd={addDaysYmd(ymdToday(), -365 * 5)}
                                maximumYmd={ymdToday()}
                                disabled={busy}
                                isDark={isDark}
                                T={T}
                            />
                        </View>

                        {payment ? (
                            <Pressable
                                onPress={remove}
                                disabled={busy}
                                style={({ pressed }) => [styles.card, local.delete, { backgroundColor: T.card, opacity: pressed ? 0.7 : 1 }]}
                                accessibilityRole="button"
                            >
                                {deleting ? <ActivityIndicator /> : <Text style={[typography.bodyEmphasized, { color: T.danger }]}>Delete payment</Text>}
                            </Pressable>
                        ) : null}

                        <ErrorCard message={error} title="Couldn't save" T={T} />
                    </ScrollView>

                    <View style={[local.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
                        <View style={local.privacy}>
                            <Ionicons name={l.outside ? "lock-closed-outline" : "notifications-outline"} size={13} color={T.muted} style={{ marginTop: 2 }} />
                            <Text style={[typography.caption1, { color: T.muted, flex: 1 }]}>{told} It counts straight away.</Text>
                        </View>
                        <Pressable
                            onPress={save}
                            disabled={busy}
                            style={({ pressed }) => [local.sendBtn, { backgroundColor: ready ? T.accent : T.chip, opacity: pressed ? 0.85 : 1 }]}
                            accessibilityRole="button"
                            accessibilityLabel={buttonLabel}
                        >
                            {saving ? <ActivityIndicator color="#fff" /> : <Text style={[typography.headline, { color: ready ? "#fff" : T.muted }]}>{buttonLabel}</Text>}
                        </Pressable>
                    </View>
                </View>
            </KeyboardAvoidingView>
            <KeyboardDoneBar id={DONE_BAR} />
        </Modal>
    );
}

const local = StyleSheet.create({
    amountBox: { alignItems: "center", justifyContent: "center", paddingTop: 6, paddingBottom: 4, minHeight: AMOUNT_LINE + 10 },
    amountText: { fontSize: 60, lineHeight: AMOUNT_LINE, fontWeight: "700", letterSpacing: -1, fontVariant: ["tabular-nums"] },
    amountInput: { ...StyleSheet.absoluteFillObject, color: "transparent", textAlign: "center", fontSize: 60 },
    note: { paddingHorizontal: 16, paddingVertical: 14, minHeight: 48 },
    delete: { height: 50, alignItems: "center", justifyContent: "center", marginTop: 14 },
    footer: { paddingHorizontal: 16, paddingTop: 10, gap: 10 },
    privacy: { flexDirection: "row", alignItems: "flex-start", gap: 6, paddingHorizontal: 16 },
    sendBtn: { height: 54, borderRadius: 16, alignItems: "center", justifyContent: "center" },
});
