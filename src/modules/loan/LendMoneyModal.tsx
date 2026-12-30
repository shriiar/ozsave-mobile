// src/modules/loan/LendMoneyModal.tsx
// "I lent Cara $1,000": the amount first (big, its digits roll), a note, who, and an optional pay-back-by
// date, with Send at the bottom. It's sent to Cara to
// confirm; nothing counts until they do. Opened on a loan Cara hasn't confirmed yet (or said isn't
// right), it changes it and sends it again; the person can't be changed then.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Toast from "react-native-toast-message";
import { KeyboardDoneBar } from "@/src/components/KeyboardDoneBar";
import { Ionicons } from "@/src/components/Icon";
import { tapSuccess } from "@/src/lib/haptics";
import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { RollingNumber } from "../../components/RollingText";
import { ChipSlider, DateRow, FieldError, MemberChip, SectionHeader, Separator, costFormStyles as styles, useTokens, ymdToday } from "../cost/AddCostModal";
import { ErrorCard, SheetHeader, cleanAmount } from "../income/AddIncomeModal";
import { addDaysYmd } from "../goals/GoalModal";
import { newClientId } from "../../lib/optimisticSave";
import { useLoanAction } from "./hooks";
import type { Loan } from "./api";
import { firstName, money, moneyShort } from "./format";

/** Its own name, so another sheet closing never takes this one's Done button away */
const DONE_BAR = "done-bar-LendMoneyModal";
const MAX = 1_000_000;
/** Line height of the big amount: how far each digit rolls */
const AMOUNT_LINE = 70;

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
    const insets = useSafeAreaInsets();
    const amountRef = useRef<TextInput>(null);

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
        setAmount(loan ? String(Math.round(loan.amount * 100) / 100) : "");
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

    const ready = !!person && Number.isFinite(parsed) && parsed > 0 && parsed <= MAX;
    const shown = Number.isFinite(parsed) && parsed > 0 ? `$${amount}` : "$0";
    const sendLabel = loan ? "Send again" : ready ? `Send ${moneyShort(Math.round(parsed * 100) / 100)} to ${first}` : "Send";

    return (
        <Modal visible={open} animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal={!saving} onRequestClose={saving ? () => {} : onClose}>
            <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
                <View style={[styles.modal, { backgroundColor: T.page }]}>
                    <SheetHeader title={loan ? "Change loan" : "Lend money"} onClose={onClose} saving={saving} isDark={isDark} T={T} />

                    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                        {/* The amount first and big; its digits roll as they change. The real field sits on top, unseen. */}
                        <Pressable onPress={() => amountRef.current?.focus()} style={local.amountBox} accessibilityLabel={`Amount, ${shown}`}>
                            <RollingNumber
                                value={Number.isFinite(parsed) ? parsed : 0}
                                text={shown}
                                height={AMOUNT_LINE}
                                style={[local.amountText, { color: shown === "$0" ? T.placeholder : T.text }]}
                            />
                            <TextInput
                                ref={amountRef}
                                value={amount}
                                onChangeText={(v) => {
                                    setAmount(cleanAmount(v));
                                    if (errors.amount) setErrors((x) => ({ ...x, amount: undefined }));
                                }}
                                keyboardType="decimal-pad"
                                inputAccessoryViewID={DONE_BAR}
                                editable={!saving}
                                autoFocus={!loan}
                                caretHidden
                                style={local.amountInput}
                                accessibilityLabel="Amount"
                            />
                        </Pressable>
                        <FieldError message={errors.amount} T={T} />

                        <View style={[styles.card, { backgroundColor: T.card }]}>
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

                        <SectionHeader title="LEND TO" T={T} />
                        {loan ? (
                            <View style={[styles.card, { backgroundColor: T.card }]}>
                                <View style={styles.row}>
                                    <Text style={[styles.rowLabel, { color: T.text }]}>Lent to</Text>
                                    <Text style={[typography.body, { color: T.muted }]}>{loan.other.name}</Text>
                                </View>
                            </View>
                        ) : (
                            <View>
                                {/* The same row of people as Add cost: swipe sideways in a big house */}
                                <View style={[styles.card, { backgroundColor: T.card }]}>
                                    <View style={styles.rowBlock}>
                                        <ChipSlider T={T}>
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
                                        </ChipSlider>
                                    </View>
                                </View>
                                <FieldError message={errors.who} T={T} />
                            </View>
                        )}

                        <SectionHeader title="PAY BACK BY" T={T} />
                        {hasDue ? (
                            <View style={[styles.card, { backgroundColor: T.card }]}>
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
                                <Separator T={T} />
                                <Pressable onPress={() => setHasDue(false)} disabled={saving} style={styles.row} accessibilityRole="button">
                                    <Text style={[typography.body, { color: T.danger }]}>Remove date</Text>
                                </Pressable>
                            </View>
                        ) : (
                            <Pressable
                                onPress={() => {
                                    setDue(addDaysYmd(ymdToday(), 30));
                                    setHasDue(true);
                                }}
                                disabled={saving}
                                style={({ pressed }) => [styles.card, styles.row, local.addDate, { backgroundColor: T.card, opacity: pressed ? 0.7 : 1 }]}
                                accessibilityRole="button"
                            >
                                <Ionicons name="calendar-outline" size={18} color={T.accent} />
                                <Text style={[typography.body, { color: T.accent }]}>Add a date (optional)</Text>
                            </Pressable>
                        )}
                        <Text style={[typography.footnote, local.footnote, { color: T.muted }]}>
                            {hasDue ? `${first === "them" ? "They get" : `${first} gets`} a reminder 2 days before.` : "No date: they pay it back when they can."}
                        </Text>

                        <ErrorCard message={error} title="Couldn't send" T={T} />
                    </ScrollView>

                    {/* Send at the bottom, above the keyboard, with the privacy line just over it */}
                    <View style={[local.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
                        <View style={local.privacy}>
                            <Ionicons name="lock-closed-outline" size={13} color={T.muted} style={{ marginTop: 2 }} />
                            <Text style={[typography.caption1, { color: T.muted, flex: 1 }]}>
                                Only you and {first} see this. {first === "them" ? "They confirm" : `${first} confirms`} it first. It doesn't change anyone's balance, spending or goals.
                            </Text>
                        </View>
                        <Pressable
                            onPress={send}
                            disabled={saving}
                            style={({ pressed }) => [local.sendBtn, { backgroundColor: ready ? T.accent : T.chip, opacity: pressed ? 0.85 : 1 }]}
                            accessibilityRole="button"
                            accessibilityLabel={sendLabel}
                        >
                            {saving ? (
                                <ActivityIndicator color="#fff" />
                            ) : (
                                <Text style={[typography.headline, { color: ready ? "#fff" : T.muted }]}>{sendLabel}</Text>
                            )}
                        </Pressable>
                    </View>
                </View>
            </KeyboardAvoidingView>
            <KeyboardDoneBar id={DONE_BAR} />
        </Modal>
    );
}

const local = StyleSheet.create({
    amountBox: { alignItems: "center", justifyContent: "center", paddingTop: 28, paddingBottom: 4, minHeight: AMOUNT_LINE + 32 },
    amountText: { fontSize: 60, lineHeight: AMOUNT_LINE, fontWeight: "700", letterSpacing: -1, fontVariant: ["tabular-nums"] },
    // The real field: over the rolling number, filling it, with nothing of its own showing
    amountInput: { ...StyleSheet.absoluteFillObject, color: "transparent", textAlign: "center", fontSize: 60 },
    note: { paddingHorizontal: 16, paddingVertical: 14, minHeight: 48 },
    addDate: { justifyContent: "flex-start", gap: 10 },
    footnote: { marginTop: -6, marginHorizontal: 16 },
    footer: { paddingHorizontal: 16, paddingTop: 10, gap: 10 },
    privacy: { flexDirection: "row", alignItems: "flex-start", gap: 6, paddingHorizontal: 16 },
    sendBtn: { height: 54, borderRadius: 16, alignItems: "center", justifyContent: "center" },
});
