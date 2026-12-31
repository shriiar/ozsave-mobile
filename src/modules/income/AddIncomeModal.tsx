// src/modules/income/AddIncomeModal.tsx
//
// Add income: one form for everything, in the same iOS "grouped" layout as Add Cost:
//   name, amount   ·   how often (Once / Weekly / Fortnightly / Monthly)   ·   date   ·   notes
// How often works like Calendar's "Repeat":
//   Once         one-off money (a tax refund, a gift). Today or before = received; a day ahead =
//                still to come, with a "did it arrive?" card on that day.
//   Weekly/...   wages: sets up a pay, the date is the next payday, and each payday asks if it arrived.
// Changing or stopping a pay is in PayModal.
import React, { useMemo, useRef, useState } from "react";
import { confirmSheet } from "@/src/lib/confirmSheet";
import { KeyboardDoneBar } from "@/src/components/KeyboardDoneBar";
import { tapSuccess } from "@/src/lib/haptics";
import { afterSheetGone, newClientId } from "@/src/lib/optimisticSave";
import { FadeSwapText, SlidingSegments } from "../../components/SlidingSegments";
import {
    Modal,
    View,
    Text,
    Pressable,
    ScrollView,
    TextInput,
    Platform,
    KeyboardAvoidingView,
    ActivityIndicator,
    Alert,
    StyleSheet,
} from "react-native";
import { Ionicons } from "@/src/components/Icon";
import { GlassView } from "../../components/Glass";

import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { useAddIncome, useAddPay } from "./hooks/useIncomeApi";
import type { AddIncomePayload, PayFrequency } from "./api";
import {
    DateRow,
    FieldError,
    SectionHeader,
    Separator,
    costFormStyles as styles,
    useTokens,
    type Tokens,
    ymdToday,
} from "../cost/AddCostModal";

/** Its own name, so another sheet closing never takes this one's Done button away */
const DONE_BAR = "done-bar-AddIncomeModal";

export type Repeat = "never" | PayFrequency;

type Props = {
    open: boolean;
    onClose: () => void;
    /** What Repeats starts on ("Set up your pay" opens it on Fortnightly); Once by default */
    initialRepeat?: Repeat;
    /** Try again after a failed save: opens with what was entered */
    draft?: AddIncomeDraft | null;
    /** The sheet closes as soon as Save is tapped; a save that then fails comes here (after the sheet has gone) */
    onSaveFailed?: (failure: AddIncomeFailure) => void;
};

/**
 * What was entered, kept for Try again, with the phone's tag (clientId) it was sent with. The tag is used
 * again only while nothing has changed (taggedAs), so a save that did arrive after all is never added twice,
 * and a changed one is a new save.
 */
export type AddIncomeDraft = { form: FormState; clientId: string; taggedAs: string };
export type AddIncomeFailure = { name: string; repeating: boolean; draft: AddIncomeDraft; error: unknown };

type FormState = {
    name: string;
    amount: string;
    repeat: Repeat;
    date: string; // YYYY-MM-DD; the next payday when it repeats
    notes: string;
};

const REPEATS: { value: Repeat; label: string }[] = [
    { value: "never", label: "Once" },
    { value: "weekly", label: "Weekly" },
    { value: "fortnightly", label: "Fortnightly" },
    { value: "monthly", label: "Monthly" },
];
const EVERY_WORD: Record<PayFrequency, string> = { weekly: "week", fortnightly: "fortnight", monthly: "month" };

/** "Thu 18 Dec" */
function shortDay(ymd: string) {
    const [y, m, d] = ymd.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" }).replace(",", "");
}

type Errors = { name?: string; amount?: string };

/** Keeps what was typed a money amount: digits, one dot, two decimals ("1800.00164" can't happen) */
export function cleanAmount(v: string) {
    const digits = v.replace(/[^0-9.]/g, "");
    const [whole, ...rest] = digits.split(".");
    return rest.length ? `${whole}.${rest.join("").slice(0, 2)}` : whole;
}

export function validateIncome(form: { name: string; amount: string }): Errors {
    const e: Errors = {};
    const name = form.name.trim();
    if (!name) e.name = "Give it a name.";
    else if (name.length < 3) e.name = "The name needs at least 3 letters.";
    else if (name.length > 30) e.name = "The name can be up to 30 letters.";
    if (!form.amount) e.amount = "Enter the amount.";
    else if (!(Number(form.amount) > 0)) e.amount = "The amount must be more than $0.";
    else if (Number(form.amount) > 1_000_000) e.amount = "The amount can be up to $1,000,000.";
    return e;
}

/** A row of options in the neutral iOS segmented style */
export function Segmented<V extends string>({
    value,
    options,
    onChange,
    disabled,
    isDark,
    T,
}: {
    value: V;
    options: { value: V; label: string }[];
    onChange: (v: V) => void;
    disabled: boolean;
    isDark: boolean;
    T: Tokens;
}) {
    // The highlight slides to the option you tap (the Dashboard's ease), see SlidingSegments
    return (
        <SlidingSegments
            options={options}
            value={value}
            onChange={onChange}
            disabled={disabled}
            trackStyle={{ ...incomeFormStyles.segment, backgroundColor: isDark ? "rgba(118,118,128,0.24)" : "rgba(118,118,128,0.12)" }}
            thumbStyle={{
                borderRadius: 7,
                backgroundColor: isDark ? "rgba(255,255,255,0.20)" : "#FFFFFF",
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: isDark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.08)",
            }}
            itemStyle={{ paddingVertical: 6 }}
            labelStyle={(active) => [active ? typography.footnoteEmphasized : typography.footnote, { color: T.text }]}
        />
    );
}

/** Name + amount card used by the income forms */
export function NameAmountCard({
    name,
    amount,
    onName,
    onAmount,
    namePlaceholder,
    amountLabel = "Amount",
    errors,
    disabled,
    T,
}: {
    name: string;
    amount: string;
    onName: (v: string) => void;
    onAmount: (v: string) => void;
    namePlaceholder: string;
    amountLabel?: string;
    errors: Errors;
    disabled: boolean;
    T: Tokens;
}) {
    const hasError = !!(errors.name || errors.amount);
    return (
        <View style={[styles.card, { backgroundColor: T.card }, hasError ? { borderWidth: 1, borderColor: T.dangerSoft } : null]}>
            <TextInput
                value={name}
                onChangeText={onName}
                placeholder={namePlaceholder}
                placeholderTextColor={errors.name ? T.danger : T.placeholder}
                maxLength={30}
                editable={!disabled}
                returnKeyType="next"
                style={[styles.nameInput, incomeFormStyles.fullRow, { color: T.text }]}
            />
            <FieldError message={errors.name} T={T} style={{ paddingTop: 0 }} />
            <Separator T={T} />
            <View style={styles.row}>
                <Text style={[styles.rowLabel, { color: T.text }]}>{amountLabel}</Text>
                <View style={styles.amountWrap}>
                    <Text style={[typography.body, { color: errors.amount ? T.danger : amount ? T.text : T.placeholder }]}>$</Text>
                    <TextInput
                        value={amount}
                        onChangeText={(v) => onAmount(cleanAmount(v))}
                        placeholder="0.00"
                        placeholderTextColor={errors.amount ? T.danger : T.placeholder}
                        keyboardType="decimal-pad"
                        inputAccessoryViewID={DONE_BAR}
                        editable={!disabled}
                        style={[styles.amountInput, { color: T.text }]}
                    />
                </View>
            </View>
            <FieldError message={errors.amount} T={T} style={{ paddingTop: 0 }} />
        </View>
    );
}

/** Notes card (optional) */
export function NotesCard({ value, onChange, disabled, T, placeholder = "Notes (optional)" }: { value: string; onChange: (v: string) => void; disabled: boolean; T: Tokens; placeholder?: string }) {
    return (
        <View style={[styles.card, { backgroundColor: T.card }]}>
            <TextInput
                value={value}
                onChangeText={onChange}
                placeholder={placeholder}
                placeholderTextColor={T.placeholder}
                multiline
                maxLength={500}
                editable={!disabled}
                style={[styles.notesInput, { color: T.text }]}
            />
        </View>
    );
}

/** Header with X, title and Save, shared by the income sheets */
export function SheetHeader({
    title,
    onClose,
    onSave,
    saving,
    saveDisabled,
    saveLabel = "Save",
    isDark,
    T,
}: {
    title: string;
    onClose: () => void;
    /** Leave out for a sheet that only shows things (no Save button) */
    onSave?: () => void;
    saving: boolean;
    saveDisabled?: boolean;
    saveLabel?: string;
    isDark: boolean;
    T: Tokens;
}) {
    return (
        <View style={styles.header}>
            <Pressable onPress={onClose} disabled={saving} hitSlop={10} accessibilityLabel="Close">
                <GlassView isInteractive={!saving} colorScheme={isDark ? "dark" : "light"} style={styles.closeBtn}>
                    <Ionicons name="close" size={18} color={T.text} />
                </GlassView>
            </Pressable>
            <Text style={[typography.headline, { color: T.text }]}>{title}</Text>
            {onSave ? (
                <Pressable onPress={onSave} disabled={saving || saveDisabled} style={({ pressed }) => [{ opacity: pressed ? 0.9 : 1 }]}>
                    <GlassView isInteractive={!saving} tintColor={T.accent} colorScheme={isDark ? "dark" : "light"} style={styles.saveBtn}>
                        {saving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={[typography.subheadlineEmphasized, { color: "#fff" }]}>{saveLabel}</Text>}
                    </GlassView>
                </Pressable>
            ) : (
                // keeps the title centred
                <View style={styles.closeBtn} />
            )}
        </View>
    );
}

export function ErrorCard({ title = "Can’t save", message, T }: { title?: string; message: string | null; T: Tokens }) {
    if (!message) return null;
    return (
        <View style={[styles.card, styles.errorCard, { backgroundColor: T.card, borderColor: T.danger }]}>
            <Text style={[typography.subheadlineEmphasized, { color: T.danger }]}>{title}</Text>
            <Text style={[typography.footnote, { color: T.danger, marginTop: 4 }]}>{message}</Text>
        </View>
    );
}

export default function AddIncomeModal({ open, onClose, initialRepeat = "never", draft, onSaveFailed }: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);

    const add = useAddIncome();
    const addPay = useAddPay();
    // The sheet closes the moment Save is tapped (the list shows it straight away), so it never waits here
    const saving = false;

    const emptyForm = useMemo<FormState>(
        () => ({ name: "", amount: "", repeat: initialRepeat, date: ymdToday(), notes: "" }),
        // a fresh "today" each time the sheet opens
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [open]
    );

    const [form, setForm] = useState<FormState>(emptyForm);
    /** Field errors stay hidden until the first Save press, then update live as fields are fixed. */
    const [showErrors, setShowErrors] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const scrollRef = useRef<ScrollView>(null);

    React.useEffect(() => {
        if (!open) return;
        setForm(draft?.form ?? emptyForm);
        setShowErrors(false);
        setError(null);
    }, [open, emptyForm, draft]);

    const dirty = JSON.stringify(form) !== JSON.stringify(emptyForm);

    function set<K extends keyof FormState>(field: K, value: FormState[K]) {
        setForm((prev) => ({ ...prev, [field]: value }));
    }

    const errors = validateIncome(form);
    const shown: Errors = showErrors ? errors : {};
    const today = ymdToday();
    const ahead = form.date > today;
    const repeating = form.repeat !== "never";

    function setRepeat(r: Repeat) {
        // a pay's next payday can't be in the past
        setForm((prev) => ({ ...prev, repeat: r, date: r !== "never" && prev.date < today ? today : prev.date }));
    }

    function requestClose() {
        if (saving) return;
        if (!dirty) {
            onClose();
            return;
        }
        confirmSheet({ title: "Discard this income?", message: "What you've entered will be lost.", confirmText: "Discard", cancelText: "Keep editing", onConfirm: onClose });
    }

    function handleSave() {
        setError(null);
        const e = validateIncome(form);
        if (Object.keys(e).length) {
            setShowErrors(true);
            scrollRef.current?.scrollTo({ y: 0, animated: true });
            return;
        }
        // Same tag as the failed try only while nothing has changed since
        const taggedAs = JSON.stringify(form);
        const clientId = draft && draft.taggedAs === taggedAs ? draft.clientId : newClientId();
        const kept: AddIncomeDraft = { form, clientId, taggedAs };
        const name = form.name.trim();
        const repeatingNow = form.repeat !== "never";
        const closedAt = Date.now();
        const failed = (error: unknown) => afterSheetGone(closedAt, () => onSaveFailed?.({ name, repeating: repeatingNow, draft: kept, error }));
        if (repeatingNow) {
            addPay
                .mutateAsync({ name, amount: Number(form.amount), frequency: form.repeat as PayFrequency, nextPayday: form.date, notes: form.notes.trim() || null, clientId })
                .catch(failed);
        } else {
            const payload: AddIncomePayload & { clientId: string } = {
                name,
                amount: Number(form.amount),
                date: new Date(form.date).toISOString(),
                notes: form.notes.trim() || undefined,
                clientId,
            };
            add.mutateAsync(payload).catch(failed);
        }
        // Shows straight away; the server saves behind it
        tapSuccess();
        onClose();
    }

    return (
        <Modal visible={open} animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal={!dirty && !saving} onRequestClose={requestClose}>
            <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
                <View style={[styles.modal, { backgroundColor: T.page }]}>
                    <SheetHeader title="Add income" onClose={requestClose} onSave={handleSave} saving={saving} isDark={isDark} T={T} />

                    <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                        <SectionHeader title="MONEY" T={T} />
                        <NameAmountCard
                            name={form.name}
                            amount={form.amount}
                            onName={(v) => set("name", v)}
                            onAmount={(v) => set("amount", v)}
                            namePlaceholder={repeating ? "Name, like Woolworths" : "Name, like Tax refund"}
                            amountLabel={repeating ? "About how much" : "Amount"}
                            errors={shown}
                            disabled={saving}
                            T={T}
                        />

                        <SectionHeader title="HOW OFTEN" T={T} />
                        <View style={[styles.card, { backgroundColor: T.card }]}>
                            <View style={incomeFormStyles.switchWrap}>
                                <Segmented value={form.repeat} options={REPEATS} onChange={setRepeat} disabled={saving} isDark={isDark} T={T} />
                            </View>
                            <Separator T={T} />
                            <DateRow
                                label={repeating ? "Next payday" : "Date"}
                                valueYmd={form.date}
                                onChangeYmd={(v) => set("date", v)}
                                minimumYmd={repeating ? today : undefined}
                                disabled={saving}
                                isDark={isDark}
                                T={T}
                            />
                        </View>
                        <FadeSwapText
                            style={[typography.footnote, incomeFormStyles.footnote, { color: T.muted }]}
                            text={
                                repeating
                                    ? `Paid every ${EVERY_WORD[form.repeat as PayFrequency]}, from ${shortDay(form.date)}. On each payday we'll ask if it arrived, so you never add it again.`
                                    : ahead
                                      ? "Still to come. On that day we'll ask if it arrived."
                                      : "Money you've got. Wages? Pick how often you're paid and we'll ask on each payday."
                            }
                        />

                        <SectionHeader title="NOTES" T={T} />
                        <NotesCard
                            value={form.notes}
                            onChange={(v) => set("notes", v)}
                            disabled={saving}
                            T={T}
                            placeholder={repeating ? "Like Casual, rate goes up in March (optional)" : "Like Birthday money from Mum (optional)"}
                        />

                        <ErrorCard message={error} T={T} />
                    </ScrollView>
                </View>
            </KeyboardAvoidingView>
            <KeyboardDoneBar id={DONE_BAR} />
        </Modal>
    );
}

export const incomeFormStyles = StyleSheet.create({
    fullRow: { flex: 0, paddingHorizontal: 16, paddingVertical: 14 },
    switchWrap: { paddingHorizontal: 16, paddingVertical: 10 },
    segment: { flexDirection: "row", borderRadius: 9, padding: 2 },
    segItem: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 6, borderRadius: 7 },
    footnote: { marginTop: -6, marginBottom: 6, marginHorizontal: 16 },
});
