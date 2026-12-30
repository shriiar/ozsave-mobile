// src/modules/settlement/SettleUpModal.tsx
// The sheet for settling up with a housemate, the same kind of sheet as Add a payment on a loan:
//   - "pay" (you owe them): you say you paid them back. It's a request: who owes whom changes once they
//     confirm it. Opened on a request you already sent (waiting, or they didn't confirm), you change it and
//     send it again, or cancel it.
//   - "got" (they owe you): you record money they paid you. It counts straight away, as you're the one who
//     got the money. If they already said they paid you, the sheet asks about that first (Accept or Didn't get
//     it), so the same money isn't counted twice.
// The amount first (big, its digits roll), a note and the day. Never more than what's owed.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Toast from "react-native-toast-message";
import { KeyboardDoneBar } from "@/src/components/KeyboardDoneBar";
import { Ionicons } from "@/src/components/Icon";
import { tapSuccess } from "@/src/lib/haptics";
import { saveErrorText } from "@/src/lib/saveFailed";
import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { RollingNumber } from "../../components/RollingText";
import { DateRow, FieldError, SectionHeader, costFormStyles as styles, useTokens, ymdToday } from "../cost/AddCostModal";
import { ErrorCard, SheetHeader, cleanAmount } from "../income/AddIncomeModal";
import { addDaysYmd } from "../goals/GoalModal";
import { useAddSettlement, useDeleteSettlement, useEditSettlement, useRecordReceived, useRespondToSettlement } from "./hooks";
import type { SettlementRequest } from "./api";

/** Its own name, so another sheet closing never takes this one's Done button away */
const DONE_BAR = "done-bar-SettleUpModal";
const AMOUNT_LINE = 70;

const money = (n: number) => `$${(Number.isFinite(n) ? n : 0).toFixed(2)}`;
const moneyShort = (n: number) => {
    const whole = Math.abs(n - Math.round(n)) < 0.005;
    return `$${n.toLocaleString("en-AU", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 })}`;
};

/** The day (on this phone) a time falls on */
function dayOf(iso: string | null | undefined) {
    const d = iso ? new Date(iso) : new Date(NaN);
    if (Number.isNaN(d.getTime())) return ymdToday();
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** "30 Dec" */
function shortDay(iso: string | null | undefined) {
    const d = iso ? new Date(iso) : new Date(NaN);
    return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-AU", { day: "numeric", month: "short" });
}

/** No internet gets a plain message; anything else, the server's reason */
function errorText(e: any, notDone: string) {
    if (!e?.response) return `No internet, so ${notDone}. Try again when you're back online.`;
    return saveErrorText(e);
}

type Props = {
    open: boolean;
    onClose: () => void;
    /** "pay": you owe them; "got": they owe you */
    mode: "pay" | "got";
    /** The housemate */
    person: { userId: string; name: string } | null;
    /** What's owed between you, in dollars */
    owed: number;
    /** pay: a request you already sent them that's still open (waiting or not confirmed) */
    request?: SettlementRequest | null;
    /** got: their "I paid you" that's waiting for you */
    incoming?: SettlementRequest | null;
};

export function SettleUpModal({ open, onClose, mode, person, owed, request, incoming }: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const insets = useSafeAreaInsets();
    const amountRef = useRef<TextInput>(null);
    const add = useAddSettlement();
    const edit = useEditSettlement();
    const cancel = useDeleteSettlement();
    const record = useRecordReceived();
    const respond = useRespondToSettlement();

    const [amount, setAmount] = useState("");
    const [note, setNote] = useState("");
    const [day, setDay] = useState(ymdToday());
    const [amountError, setAmountError] = useState<string | undefined>();
    const [error, setError] = useState<string | null>(null);
    /** What a new payment's amount is while the box is empty: all that's owed. Typing starts fresh. */
    const [prefill, setPrefill] = useState("");

    const pay = mode === "pay";
    const asking = !pay && !!incoming; // they already said they paid: answer that first

    useEffect(() => {
        if (!open) return;
        // A new payment starts at all that's owed (often it's settled in one go). The box stays empty and shows
        // it, so the first key press starts a new amount. Changing a request edits its amount.
        setPrefill(request ? "" : String(Math.round(owed * 100) / 100));
        setAmount(request ? String(request.amount) : "");
        setNote(request?.note ?? "");
        setDay(request ? dayOf(request.date ?? null) : ymdToday());
        setAmountError(undefined);
        setError(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const typed = amount === "" ? prefill : amount;
    const parsed = useMemo(() => Number(typed), [typed]);
    if (!person) return null;

    const first = person.name.trim().split(/\s+/)[0] || "them";
    const green = isDark ? "#30D158" : "#248A3D";
    const busy = add.isPending || edit.isPending || cancel.isPending || record.isPending || respond.isPending;
    const owedCents = Math.round(owed * 100);
    const cents = Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
    const tooMuch = cents > owedCents;
    const ready = cents > 0 && !tooMuch;
    const leftAfter = Math.max(0, owedCents - cents);

    function done(text1: string, text2?: string) {
        tapSuccess();
        Toast.show({ type: "success", text1, text2, position: "top", visibilityTime: 3500, onPress: () => Toast.hide() });
        onClose();
    }

    async function save() {
        if (busy) return;
        if (!Number.isFinite(parsed) || cents <= 0) return setAmountError("Enter an amount greater than $0.");
        if (tooMuch) return setAmountError(pay ? `You only owe ${first} ${money(owed)}.` : `${first} only owes you ${money(owed)}.`);
        const amt = cents / 100;
        try {
            if (!pay) {
                await record.mutateAsync({ from: person!.userId, amount: amt, notes: note.trim() || undefined, date: day });
                return done(`Recorded ${money(amt)} from ${first}`, leftAfter === 0 ? `${first} doesn't owe you anything now.` : `${first} still owes you ${money(leftAfter / 100)}.`);
            }
            if (request) {
                const dayChanged = day !== dayOf(request.date ?? null);
                await edit.mutateAsync({ id: request._id, payload: { amount: amt, notes: note.trim(), ...(dayChanged ? { date: day } : {}) } });
                return done(`Sent to ${first} again`, `Who owes whom changes once ${first} confirms ${money(amt)}.`);
            }
            await add.mutateAsync({ payTo: person!.userId, amount: amt, notes: note.trim() || undefined, date: day });
            done(`Sent to ${first}`, `Who owes whom changes once ${first} confirms ${money(amt)}.`);
        } catch (e: any) {
            setError(errorText(e, pay ? "it wasn't sent" : "it wasn't recorded"));
        }
    }

    async function cancelRequest() {
        if (busy || !request) return;
        try {
            await cancel.mutateAsync(request._id);
            done("Payment cancelled", "Nothing changed in who owes whom.");
        } catch (e: any) {
            setError(errorText(e, "it wasn't cancelled"));
        }
    }

    async function answer(accept: boolean) {
        if (busy || !incoming) return;
        try {
            await respond.mutateAsync({ id: incoming._id, accept });
            done(accept ? `Accepted ${money(incoming.amount)} from ${first}` : `Turned down ${first}'s payment`, accept ? "Who owes whom is updated." : `${first} can change it and send it again.`);
        } catch (e: any) {
            setError(errorText(e, "nothing was changed"));
        }
    }

    const title = !pay ? `${first} paid you` : !request ? "Settle up" : request.status === "rejected" ? "Send again" : "Change payment";
    const status = asking
        ? `${first} says they paid you ${money(incoming!.amount)}${incoming!.date ? ` on ${shortDay(incoming!.date)}` : ""}. Did you get it?`
        : !request
          ? null
          : request.status === "rejected"
            ? `${first} didn't confirm your ${money(request.amount)} payment. Change it and send it again, or cancel it.`
            : `Waiting for ${first} to confirm ${money(request.amount)}.`;
    const shown = Number.isFinite(parsed) && parsed > 0 ? `$${typed}` : "$0";
    const after = tooMuch
        ? pay
            ? `You only owe ${first} ${money(owed)}.`
            : `${first} only owes you ${money(owed)}.`
        : cents <= 0
          ? pay
              ? `You owe ${first} ${money(owed)}.`
              : `${first} owes you ${money(owed)}.`
          : leftAfter === 0
            ? "That settles it in full."
            : `${money(leftAfter / 100)} still owed after this.`;
    const told = pay
        ? request
            ? `${first} gets a notification.`
            : `${first} confirms it, then who owes whom changes.`
        : `Counts straight away: you're the one who got the money, so nobody has to confirm it. ${first} gets a notification.`;
    const buttonLabel = !pay
        ? ready
            ? `Record ${moneyShort(cents / 100)} from ${first}`
            : `Record a payment`
        : request
          ? "Send again"
          : ready
            ? `Send ${moneyShort(cents / 100)} to ${first}`
            : "Send";

    return (
        <Modal visible={open} animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal={!busy} onRequestClose={busy ? () => {} : onClose}>
            <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
                <View style={[styles.modal, { backgroundColor: T.page }]}>
                    <SheetHeader title={title} onClose={onClose} saving={busy} isDark={isDark} T={T} />

                    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                        {status ? (
                            <View style={[styles.card, local.status, { backgroundColor: T.card }]}>
                                <Ionicons
                                    name={asking ? "chatbubble-outline" : request?.status === "rejected" ? "close-circle" : "time-outline"}
                                    size={16}
                                    color={request?.status === "rejected" && !asking ? T.danger : T.muted}
                                    style={{ marginTop: 2 }}
                                />
                                <Text style={[typography.subheadline, { color: request?.status === "rejected" && !asking ? T.danger : T.text, flex: 1 }]}>{status}</Text>
                            </View>
                        ) : null}

                        {asking ? (
                            <>
                                <View style={local.answerRow}>
                                    <Pressable
                                        onPress={() => answer(false)}
                                        disabled={busy}
                                        style={({ pressed }) => [local.answerBtn, { backgroundColor: T.card, opacity: pressed ? 0.7 : 1 }]}
                                        accessibilityRole="button"
                                    >
                                        <Text style={[typography.headline, { color: T.danger }]}>Didn't get it</Text>
                                    </Pressable>
                                    <Pressable
                                        onPress={() => answer(true)}
                                        disabled={busy}
                                        style={({ pressed }) => [local.answerBtn, { backgroundColor: green, opacity: pressed ? 0.85 : 1 }]}
                                        accessibilityRole="button"
                                    >
                                        {respond.isPending ? (
                                            <ActivityIndicator color="#000" />
                                        ) : (
                                            <Text style={[typography.headline, { color: "#000" }]}>Accept {moneyShort(incoming!.amount)}</Text>
                                        )}
                                    </Pressable>
                                </View>
                                <Text style={[typography.footnote, { color: T.muted, marginHorizontal: 16, marginTop: 14 }]}>
                                    Accept or turn down {first}'s payment first. Then you can record anything else {first} paid you.
                                </Text>
                            </>
                        ) : (
                            <>
                                <Text style={[typography.footnote, { color: T.muted, textAlign: "center", marginTop: 6 }]}>
                                    {pay ? `You paid ${first} back` : `${first} paid you back`}
                                </Text>
                                <Pressable onPress={() => amountRef.current?.focus()} style={local.amountBox} accessibilityLabel={`Amount, ${shown}`}>
                                    <RollingNumber
                                        value={Number.isFinite(parsed) ? parsed : 0}
                                        text={shown}
                                        height={AMOUNT_LINE}
                                        style={[local.amountText, { color: shown === "$0" ? T.placeholder : tooMuch ? T.danger : pay ? T.text : green }]}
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
                                        autoFocus={!request}
                                        caretHidden
                                        // Taps go to the box around it, which focuses it (a tap on the hidden text would move its cursor)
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
                                        placeholder={pay ? "Note, like Bank transfer (optional)" : "Note, like Cash (optional)"}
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
                                        label={pay ? "Paid on" : "Got it on"}
                                        valueYmd={day}
                                        onChangeYmd={setDay}
                                        minimumYmd={addDaysYmd(ymdToday(), -365)}
                                        maximumYmd={ymdToday()}
                                        disabled={busy}
                                        isDark={isDark}
                                        T={T}
                                    />
                                </View>

                                {request ? (
                                    <Pressable
                                        onPress={cancelRequest}
                                        disabled={busy}
                                        style={({ pressed }) => [styles.card, local.cancel, { backgroundColor: T.card, opacity: pressed ? 0.7 : 1 }]}
                                        accessibilityRole="button"
                                    >
                                        {cancel.isPending ? <ActivityIndicator /> : <Text style={[typography.bodyEmphasized, { color: T.danger }]}>Cancel payment</Text>}
                                    </Pressable>
                                ) : null}
                            </>
                        )}

                        <ErrorCard message={error} title={asking ? "Couldn't do that" : pay ? "Couldn't send" : "Couldn't save"} T={T} />
                    </ScrollView>

                    {asking ? null : (
                        <View style={[local.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
                            <View style={local.privacy}>
                                <Ionicons name="notifications-outline" size={13} color={T.muted} style={{ marginTop: 2 }} />
                                <Text style={[typography.caption1, { color: T.muted, flex: 1 }]}>{told}</Text>
                            </View>
                            <Pressable
                                onPress={save}
                                disabled={busy}
                                style={({ pressed }) => [local.sendBtn, { backgroundColor: ready ? T.accent : T.chip, opacity: pressed ? 0.85 : 1 }]}
                                accessibilityRole="button"
                                accessibilityLabel={buttonLabel}
                            >
                                {add.isPending || edit.isPending || record.isPending ? (
                                    <ActivityIndicator color="#fff" />
                                ) : (
                                    <Text style={[typography.headline, { color: ready ? "#fff" : T.muted }]}>{buttonLabel}</Text>
                                )}
                            </Pressable>
                        </View>
                    )}
                </View>
            </KeyboardAvoidingView>
            <KeyboardDoneBar id={DONE_BAR} />
        </Modal>
    );
}

const local = StyleSheet.create({
    status: { flexDirection: "row", alignItems: "flex-start", gap: 10, paddingHorizontal: 14, paddingVertical: 12, marginTop: 6 },
    answerRow: { flexDirection: "row", gap: 10, marginTop: 12 },
    answerBtn: { flex: 1, height: 54, borderRadius: 16, alignItems: "center", justifyContent: "center" },
    amountBox: { alignItems: "center", justifyContent: "center", paddingTop: 6, paddingBottom: 4, minHeight: AMOUNT_LINE + 10 },
    amountText: { fontSize: 60, lineHeight: AMOUNT_LINE, fontWeight: "700", letterSpacing: -1, fontVariant: ["tabular-nums"] },
    amountInput: { ...StyleSheet.absoluteFillObject, color: "transparent", textAlign: "center", fontSize: 60 },
    note: { paddingHorizontal: 16, paddingVertical: 14, minHeight: 48 },
    cancel: { height: 50, alignItems: "center", justifyContent: "center", marginTop: 14 },
    footer: { paddingHorizontal: 16, paddingTop: 10, gap: 10 },
    privacy: { flexDirection: "row", alignItems: "flex-start", gap: 6, paddingHorizontal: 16 },
    sendBtn: { height: 54, borderRadius: 16, alignItems: "center", justifyContent: "center" },
});
