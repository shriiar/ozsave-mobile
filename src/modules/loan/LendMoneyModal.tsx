// src/modules/loan/LendMoneyModal.tsx
// "I lent Cara $1,000": who, how much, a note, and an optional pay-back-by date. It's sent to Cara to
// confirm; nothing counts until they do. Opened on a loan Cara hasn't confirmed yet (or said isn't
// right), it changes it and sends it again; the person can't be changed then.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import Toast from "react-native-toast-message";
import { KeyboardDoneBar } from "@/src/components/KeyboardDoneBar";
import { Ionicons } from "@/src/components/Icon";
import { tapSuccess } from "@/src/lib/haptics";
import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { DateRow, FieldError, MemberChip, SectionHeader, Separator, costFormStyles as styles, useTokens, ymdToday } from "../cost/AddCostModal";
import { ErrorCard, SheetHeader, cleanAmount } from "../income/AddIncomeModal";
import { addDaysYmd } from "../goals/GoalModal";
import { newClientId } from "../../lib/optimisticSave";
import { useLoanAction } from "./hooks";
import type { Loan } from "./api";
import { firstName, money } from "./format";

/** Its own name, so another sheet closing never takes this one's Done button away */
const DONE_BAR = "done-bar-LendMoneyModal";
const MAX = 1_000_000;

type Member = { _id: string; name: string };

type Props = {
    open: boolean;
    onClose: () => void;
    housemates: Member[];
    /** null = a new loan; else a loan not confirmed yet, to change */
    loan: Loan | null;
};

export function LendMoneyModal({ open, onClose, housemates, loan }: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const action = useLoanAction();

    const [who, setWho] = useState<string | null>(null);
    const [amount, setAmount] = useState("");
    const [note, setNote] = useState("");
    const [hasDue, setHasDue] = useState(false);
    const [due, setDue] = useState(addDaysYmd(ymdToday(), 30));
    const [errors, setErrors] = useState<{ who?: string; amount?: string }>({});
    const [error, setError] = useState<string | null>(null);
    // The same tag for every try while the sheet is open, so a save that did reach the server isn't added twice
    const clientId = useRef(newClientId());

    useEffect(() => {
        if (!open) return;
        clientId.current = newClientId();
        setWho(loan ? String(loan.other._id) : housemates.length === 1 ? String(housemates[0]._id) : null);
        setAmount(loan ? loan.amount.toFixed(2) : "");
        setNote(loan?.note ?? "");
        setHasDue(!!loan?.dueDate);
        setDue(loan?.dueDate ?? addDaysYmd(ymdToday(), 30));
        setErrors({});
        setError(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const saving = action.isPending;
    const person = loan ? loan.other : housemates.find((m) => String(m._id) === who) ?? null;
    const first = person ? firstName(person.name) : "them";
    const parsed = useMemo(() => Number(amount), [amount]);

    async function send() {
        if (saving) return;
        const e: typeof errors = {};
        if (!person) e.who = "Choose who you lent it to.";
        if (!Number.isFinite(parsed) || parsed <= 0) e.amount = "Enter how much you lent.";
        else if (parsed > MAX) e.amount = "That's more than $1,000,000.";
        setErrors(e);
        if (e.who || e.amount || !person) return;
        const amt = Math.round(parsed * 100) / 100;
        const dueDate = hasDue ? due : null;
        try {
            if (loan) {
                await action.mutateAsync({ kind: "edit", id: loan._id, payload: { amount: amt, notes: note.trim(), dueDate } });
            } else {
                await action.mutateAsync({
                    kind: "add",
                    payload: { borrower: String(person._id), amount: amt, notes: note.trim() || undefined, dueDate, clientId: clientId.current },
                });
            }
            tapSuccess();
            Toast.show({
                type: "success",
                text1: loan ? `Sent to ${first} again` : `Sent to ${first}`,
                text2: `It counts once ${first} confirms ${money(amt)}.`,
                position: "top",
                visibilityTime: 3500,
                onPress: () => Toast.hide(),
            });
            onClose();
        } catch (err: any) {
            setError(err?.message || "Couldn't send that. Try again.");
        }
    }

    return (
        <Modal visible={open} animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal={!saving} onRequestClose={saving ? () => {} : onClose}>
            <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
                <View style={[styles.modal, { backgroundColor: T.page }]}>
                    <SheetHeader title={loan ? "Change loan" : "Lend money"} onClose={onClose} onSave={send} saving={saving} saveLabel={loan ? "Send again" : "Send"} isDark={isDark} T={T} />

                    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                        <SectionHeader title="WHO" T={T} />
                        {loan ? (
                            <View style={[styles.card, { backgroundColor: T.card }]}>
                                <View style={styles.row}>
                                    <Text style={[styles.rowLabel, { color: T.text }]}>Lent to</Text>
                                    <Text style={[typography.body, { color: T.muted }]}>{loan.other.name}</Text>
                                </View>
                            </View>
                        ) : (
                            <View>
                                <View style={local.chips}>
                                    {housemates.map((m) => (
                                        <MemberChip
                                            key={m._id}
                                            member={{ _id: String(m._id), name: m.name, email: "" }}
                                            selected={who === String(m._id)}
                                            onPress={() => {
                                                setWho(String(m._id));
                                                setErrors((x) => ({ ...x, who: undefined }));
                                            }}
                                            disabled={saving}
                                            T={T}
                                        />
                                    ))}
                                </View>
                                <FieldError message={errors.who} T={T} />
                            </View>
                        )}

                        <SectionHeader title="HOW MUCH" T={T} />
                        <View style={[styles.card, { backgroundColor: T.card }]}>
                            <View style={styles.row}>
                                <Text style={[styles.rowLabel, { color: T.text }]}>Amount</Text>
                                <View style={[styles.amountWrap, { flex: 1, justifyContent: "flex-end" }]}>
                                    <Text style={[typography.body, { color: amount ? T.text : T.placeholder }]}>$</Text>
                                    <TextInput
                                        value={amount}
                                        onChangeText={(v) => {
                                            setAmount(cleanAmount(v));
                                            if (errors.amount) setErrors((x) => ({ ...x, amount: undefined }));
                                        }}
                                        placeholder="0.00"
                                        placeholderTextColor={T.placeholder}
                                        keyboardType="decimal-pad"
                                        inputAccessoryViewID={DONE_BAR}
                                        editable={!saving}
                                        autoFocus={!loan}
                                        style={[styles.amountInput, { color: T.text }]}
                                        accessibilityLabel="Amount"
                                    />
                                </View>
                            </View>
                            <Separator T={T} />
                            <TextInput
                                value={note}
                                onChangeText={setNote}
                                placeholder="Note, like For rent (optional)"
                                placeholderTextColor={T.placeholder}
                                editable={!saving}
                                maxLength={200}
                                style={[typography.body, local.note, { color: T.text }]}
                                accessibilityLabel="Note"
                            />
                        </View>
                        <FieldError message={errors.amount} T={T} />

                        <SectionHeader title="PAY BACK BY" T={T} />
                        <View style={[styles.card, { backgroundColor: T.card }]}>
                            <View style={styles.row}>
                                <Text style={[styles.rowLabel, { color: T.text }]}>Set a date</Text>
                                <Switch value={hasDue} onValueChange={setHasDue} disabled={saving} trackColor={{ true: T.accent, false: undefined }} />
                            </View>
                            {hasDue ? (
                                <>
                                    <Separator T={T} />
                                    <DateRow
                                        label="Date"
                                        valueYmd={due}
                                        onChangeYmd={setDue}
                                        minimumYmd={ymdToday()}
                                        maximumYmd={addDaysYmd(ymdToday(), 365 * 5)}
                                        disabled={saving}
                                        isDark={isDark}
                                        T={T}
                                    />
                                </>
                            ) : null}
                        </View>
                        <Text style={[typography.footnote, local.footnote, { color: T.muted }]}>
                            {hasDue ? `${first === "them" ? "They get" : `${first} gets`} a reminder 2 days before.` : "No date: they pay it back when they can."}
                        </Text>

                        <View style={[styles.card, local.privacy, { backgroundColor: T.card }]}>
                            <Ionicons name="lock-closed-outline" size={18} color={T.muted} />
                            <Text style={[typography.footnote, { color: T.muted, flex: 1 }]}>
                                Only you and {first} see this. {first === "them" ? "They confirm" : `${first} confirms`} it first. It doesn't change anyone's balance, spending or goals.
                            </Text>
                        </View>

                        <ErrorCard message={error} title="Couldn't send" T={T} />
                    </ScrollView>
                </View>
            </KeyboardAvoidingView>
            <KeyboardDoneBar id={DONE_BAR} />
        </Modal>
    );
}

const local = StyleSheet.create({
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 4 },
    note: { paddingHorizontal: 16, paddingVertical: 14, minHeight: 48 },
    footnote: { marginTop: -6, marginHorizontal: 16 },
    privacy: { flexDirection: "row", alignItems: "flex-start", gap: 10, padding: 14, marginTop: 4 },
});
