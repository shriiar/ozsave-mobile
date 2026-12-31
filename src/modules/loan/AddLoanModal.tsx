// src/modules/loan/AddLoanModal.tsx
// "Add a loan": I lent / I borrowed, the amount (big, its digits roll), a note, who, and an optional
// pay-back-by date, with the button at the bottom. Who: "+ Someone else" first (type any name: only you
// see that loan), then housemates (they see it and get a notification). It counts straight away.
// Opened on a loan you added, it changes it ("Change loan"): the person and the direction stay, a typed
// name can be changed, and the total can't go below what's been paid back.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Reanimated, { FadeInDown, LayoutAnimationConfig } from "react-native-reanimated";
import Toast from "react-native-toast-message";
import { KeyboardDoneBar } from "@/src/components/KeyboardDoneBar";
import { Ionicons } from "@/src/components/Icon";
import { tapSuccess } from "@/src/lib/haptics";
import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { RollingNumber } from "../../components/RollingText";
import { ChipSlider, DateRow, FieldError, MemberChip, SectionHeader, Separator, costFormStyles as styles, useTokens, ymdToday, type Tokens } from "../cost/AddCostModal";
import { ErrorCard, Segmented, SheetHeader, cleanAmount } from "../income/AddIncomeModal";
import { addDaysYmd } from "../goals/GoalModal";
import { newClientId } from "../../lib/optimisticSave";
import { loanErrorText, useLoanAction } from "./hooks";
import type { Loan } from "./api";
import { firstName, money, moneyShort } from "./format";
import { EASE, MOVE_MS, sectionIn, sectionOut, smoothLayout } from "../dashboard/components/period/motion";

/** The name field and the date card ease in (a short drop and a fade) and out, and what's under them slides
 *  to its new place, the same calm motion as the Goals page, instead of everything jumping */
const fieldIn = FadeInDown.duration(MOVE_MS).easing(EASE);

/** Its own name, so another sheet closing never takes this one's Done button away */
const DONE_BAR = "done-bar-AddLoanModal";
const MAX = 1_000_000;
/** Line height of the big amount: how far each digit rolls */
const AMOUNT_LINE = 70;
/** "+ Someone else" in the row of people */
const SOMEONE = "__someone__";

type Member = { _id: string; name: string };
type Direction = "lent" | "borrowed";

type Props = {
    open: boolean;
    onClose: () => void;
    housemates: Member[];
    /** null = a new loan; else a loan you added, to change */
    loan: Loan | null;
};

export function AddLoanModal({ open, onClose, housemates, loan }: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const action = useLoanAction();
    const insets = useSafeAreaInsets();
    const amountRef = useRef<TextInput>(null);

    const [direction, setDirection] = useState<Direction>("lent");
    /** a housemate's id, SOMEONE, or nothing picked yet */
    const [who, setWho] = useState<string | null>(null);
    const [name, setName] = useState("");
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
        setDirection(loan ? (loan.role === "lender" ? "lent" : "borrowed") : "lent");
        // No housemates: it can only be someone else
        setWho(loan ? (loan.outside ? SOMEONE : String(loan.other._id)) : housemates.length ? null : SOMEONE);
        setName(loan?.outside ? loan.other.name : "");
        setAmount(loan ? String(Math.round(loan.amount * 100) / 100) : "");
        setNote(loan?.note ?? "");
        setHasDue(!!loan?.dueDate);
        setDue(loan?.dueDate ?? addDaysYmd(ymdToday(), 30));
        setErrors({});
        setError(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const saving = action.isPending;
    const lent = direction === "lent";
    const outside = who === SOMEONE;
    const housemate = !outside && who ? housemates.find((m) => String(m._id) === who) ?? (loan && !loan.outside ? { _id: String(loan.other._id), name: loan.other.name } : null) : null;
    /** how the other person is called here: "Cara", "Mum and Dad", or nothing yet */
    const label = outside ? name.trim() : housemate ? firstName(housemate.name) : "";
    const parsed = useMemo(() => Number(amount), [amount]);
    const paidCents = loan?.paidCents ?? 0;

    async function save() {
        if (saving) return;
        const e: typeof errors = {};
        if (!who) e.who = lent ? "Choose who you lent it to." : "Choose who you borrowed it from.";
        else if (outside && !name.trim()) e.who = "Type their name.";
        if (!Number.isFinite(parsed) || parsed <= 0) e.amount = lent ? "Enter how much you lent." : "Enter how much you borrowed.";
        else if (parsed > MAX) e.amount = "That's more than $1,000,000.";
        else if (loan && Math.round(parsed * 100) < paidCents) e.amount = `${money(paidCents / 100)} has been paid back, so the total can't be less than that.`;
        setErrors(e);
        if (e.who || e.amount) return;
        const amt = Math.round(parsed * 100) / 100;
        const dueDate = hasDue ? due : null;
        try {
            if (loan) {
                await action.mutateAsync({
                    kind: "edit",
                    id: loan._id,
                    payload: { amount: amt, notes: note.trim(), dueDate, ...(loan.outside ? { name: name.trim() } : {}) },
                });
            } else {
                await action.mutateAsync({
                    kind: "add",
                    payload: {
                        direction,
                        ...(outside ? { name: name.trim() } : { person: String(housemate!._id) }),
                        amount: amt,
                        notes: note.trim() || undefined,
                        dueDate,
                        clientId: clientId.current,
                    },
                });
            }
            tapSuccess();
            const paidOff = !!loan && Math.round(amt * 100) === paidCents && paidCents > 0;
            Toast.show({
                type: "success",
                text1: loan ? (paidOff ? "Marked as paid back" : "Loan changed") : "Loan added",
                text2: outside ? "Only you can see it." : `${label} can see it${loan ? "" : " now"}.`,
                position: "top",
                visibilityTime: 3000,
                onPress: () => Toast.hide(),
            });
            onClose();
        } catch (err: any) {
            setError(loanErrorText(err, loan ? "your change wasn't saved" : "the loan wasn't added"));
        }
    }

    const ready = !!who && (!outside || !!name.trim()) && Number.isFinite(parsed) && parsed > 0 && parsed <= MAX;
    const shown = Number.isFinite(parsed) && parsed > 0 ? `$${amount}` : "$0";
    const amt = moneyShort(Math.round(parsed * 100) / 100);
    const buttonLabel = loan ? "Save" : ready ? (lent ? `Add ${amt} loan to ${label}` : `Add ${amt} borrowed from ${label}`) : "Add a loan";

    // Who gets the reminder: the borrower, or me when the borrower isn't in the app
    const dueNote = hasDue
        ? lent
            ? outside
                ? `You get a reminder 2 days before${label ? ` (${label} isn't in the app)` : ""}.`
                : `${label || "They"} ${label ? "gets" : "get"} a reminder 2 days before.`
            : "You get a reminder 2 days before."
        : lent
          ? "No date: they pay it back when they can."
          : "No date: you pay it back when you can.";

    const privacy = !who
        ? "It counts straight away. It doesn't change who owes whom, spending or goals."
        : outside
          ? `Only you see this loan. ${label || "They"} ${label ? "isn't" : "aren't"} in the app, so you record what ${lent ? "they pay" : "you pay"} back.`
          : lent
            ? `${label} sees this loan and gets a notification. It counts straight away. It doesn't change who owes whom, spending or goals.`
            : `${label} sees this loan and gets a notification. You added it, so only you can change or delete it.`;

    return (
        <Modal visible={open} animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal={!saving} onRequestClose={saving ? () => {} : onClose}>
            <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
                <View style={[styles.modal, { backgroundColor: T.page }]}>
                    <SheetHeader title={loan ? "Change loan" : "Add a loan"} onClose={onClose} saving={saving} isDark={isDark} T={T} />

                    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                    {/* Nothing eases in when the sheet opens; only what changes after that */}
                    <LayoutAnimationConfig skipEntering>
                        {!loan ? (
                            <Segmented
                                value={direction}
                                options={[
                                    { value: "lent", label: "I lent" },
                                    { value: "borrowed", label: "I borrowed" },
                                ]}
                                onChange={(v) => setDirection(v)}
                                disabled={saving}
                                isDark={isDark}
                                T={T}
                            />
                        ) : null}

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
                                // No keypad on open: it would cover who the loan is with. Tap the amount to type.
                                caretHidden
                                // Taps go to the box around it, which focuses it: a tap on the hidden text would move
                                // the hidden cursor, so backspace did nothing and digits went in front
                                pointerEvents="none"
                                style={local.amountInput}
                                accessibilityLabel="Amount"
                            />
                        </Pressable>
                        <FieldError message={errors.amount} T={T} />
                        {loan && paidCents > 0 ? (
                            <Text style={[typography.footnote, local.footnote, { color: T.muted, marginTop: -2, textAlign: "center" }]}>
                                {money(paidCents / 100)} paid back so far. Make it {moneyShort(paidCents / 100)} to mark it paid back.
                            </Text>
                        ) : null}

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

                        <SectionHeader title={lent ? "LEND TO" : "BORROWED FROM"} T={T} />
                        {loan && !loan.outside ? (
                            <View style={[styles.card, { backgroundColor: T.card }]}>
                                <View style={styles.row}>
                                    <Text style={[styles.rowLabel, { color: T.text }]}>{lent ? "Lent to" : "Borrowed from"}</Text>
                                    <Text style={[typography.body, { color: T.muted }]}>{loan.other.name}</Text>
                                </View>
                            </View>
                        ) : (
                            <View style={{ gap: 10 }}>
                                {/* Someone else first, then the same row of people as Add cost (swipe sideways in a big house) */}
                                {!loan && housemates.length ? (
                                    <View style={[styles.card, { backgroundColor: T.card }]}>
                                        <View style={styles.rowBlock}>
                                            <ChipSlider T={T}>
                                                <SomeoneChip
                                                    selected={outside}
                                                    onPress={() => {
                                                        setWho(SOMEONE);
                                                        setErrors((x) => ({ ...x, who: undefined }));
                                                    }}
                                                    disabled={saving}
                                                    T={T}
                                                />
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
                                ) : null}
                                {outside ? (
                                    <Reanimated.View entering={fieldIn} exiting={sectionOut} style={[styles.card, { backgroundColor: T.card }]}>
                                        <TextInput
                                            value={name}
                                            onChangeText={(v) => {
                                                setName(v);
                                                if (errors.who) setErrors((x) => ({ ...x, who: undefined }));
                                            }}
                                            placeholder={lent ? "Who did you lend it to?" : "Who did you borrow it from?"}
                                            placeholderTextColor={T.placeholder}
                                            editable={!saving}
                                            maxLength={60}
                                            autoCapitalize="words"
                                            autoFocus={!loan && housemates.length > 0}
                                            returnKeyType="done"
                                            style={[typography.body, local.note, { color: T.text }]}
                                            accessibilityLabel="Their name"
                                        />
                                    </Reanimated.View>
                                ) : null}
                                <FieldError message={errors.who} T={T} />
                            </View>
                        )}

                        <Reanimated.View layout={smoothLayout} style={local.stack}>
                        <SectionHeader title="PAY BACK BY" T={T} />
                        {hasDue ? (
                            <Reanimated.View key="date" entering={fieldIn} style={[styles.card, { backgroundColor: T.card }]}>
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
                            </Reanimated.View>
                        ) : (
                            <Reanimated.View key="add-date" entering={sectionIn}>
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
                            </Reanimated.View>
                        )}
                        <Reanimated.View layout={smoothLayout}>
                            <Text style={[typography.footnote, local.footnote, { color: T.muted }]}>{dueNote}</Text>
                        </Reanimated.View>

                        <ErrorCard message={error} title="Couldn't save" T={T} />
                        </Reanimated.View>
                    </LayoutAnimationConfig>
                    </ScrollView>

                    {/* The button at the bottom, above the keyboard, with the privacy line just over it */}
                    <View style={[local.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
                        <View style={local.privacy}>
                            <Ionicons name="lock-closed-outline" size={13} color={T.muted} style={{ marginTop: 2 }} />
                            <Text style={[typography.caption1, { color: T.muted, flex: 1 }]}>{privacy}</Text>
                        </View>
                        <Pressable
                            onPress={save}
                            disabled={saving}
                            style={({ pressed }) => [local.sendBtn, { backgroundColor: ready ? T.accent : T.chip, opacity: pressed ? 0.85 : 1 }]}
                            accessibilityRole="button"
                            accessibilityLabel={buttonLabel}
                        >
                            {saving ? (
                                <ActivityIndicator color="#fff" />
                            ) : (
                                <Text style={[typography.headline, { color: ready ? "#fff" : T.muted }]} numberOfLines={1}>
                                    {buttonLabel}
                                </Text>
                            )}
                        </Pressable>
                    </View>
                </View>
            </KeyboardAvoidingView>
            <KeyboardDoneBar id={DONE_BAR} />
        </Modal>
    );
}

/** "+ Someone else": first in the row of people, to type any name */
function SomeoneChip({ selected, onPress, disabled, T }: { selected: boolean; onPress: () => void; disabled: boolean; T: Tokens }) {
    return (
        <Pressable
            disabled={disabled}
            onPress={onPress}
            style={({ pressed }) => [
                local.someone,
                { backgroundColor: selected ? T.accentSoft : "transparent", borderColor: T.accent, opacity: pressed ? 0.75 : 1 },
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel="Someone else, type a name"
        >
            <View style={[local.someoneIcon, { backgroundColor: T.accentAvatar }]}>
                <Ionicons name="add" size={16} color={T.accent} />
            </View>
            <Text style={[typography.footnoteEmphasized, { color: T.accent }]}>Someone else</Text>
        </Pressable>
    );
}

const local = StyleSheet.create({
    amountBox: { alignItems: "center", justifyContent: "center", paddingTop: 22, paddingBottom: 4, minHeight: AMOUNT_LINE + 26 },
    amountText: { fontSize: 60, lineHeight: AMOUNT_LINE, fontWeight: "700", letterSpacing: -1, fontVariant: ["tabular-nums"] },
    // The real field: over the rolling number, filling it, with nothing of its own showing
    amountInput: { ...StyleSheet.absoluteFillObject, color: "transparent", textAlign: "center", fontSize: 60 },
    note: { paddingHorizontal: 16, paddingVertical: 14, minHeight: 48 },
    addDate: { justifyContent: "flex-start", gap: 10 },
    /** "Pay back by" and what follows, kept together so they slide as one when the name field comes or goes */
    stack: { gap: 12 },
    footnote: { marginTop: -6, marginHorizontal: 16 },
    footer: { paddingHorizontal: 16, paddingTop: 10, gap: 10 },
    privacy: { flexDirection: "row", alignItems: "flex-start", gap: 6, paddingHorizontal: 16 },
    sendBtn: { height: 54, borderRadius: 16, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
    // Like a person's chip, with a dashed outline and a + in place of the initials
    someone: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 4, paddingLeft: 4, paddingRight: 12, borderRadius: 999, borderWidth: 1, borderStyle: "dashed" },
    someoneIcon: { height: 24, width: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
});
