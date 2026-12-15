// src/modules/income/AddIncomeModal.tsx
//
// Add one-off money (a tax refund, a gift, a one-off job), in the same iOS "grouped" layout as Add Cost:
//   name, amount   ·   date   ·   notes
// The date says whether it's here: today or before = received; a day ahead = still to come,
// and it gets a "did it arrive?" card on that day, like a payday.
// Regular pay is set up once in PayModal instead.
import React, { useMemo, useRef, useState } from "react";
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
import { Ionicons } from "@expo/vector-icons";
import { GlassView } from "expo-glass-effect";

import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { useAddIncome } from "./hooks/useIncomeApi";
import type { AddIncomePayload } from "./api";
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

type Props = { open: boolean; onClose: () => void };

type FormState = {
    name: string;
    amount: string;
    date: string; // YYYY-MM-DD
    notes: string;
};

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
    return (
        <View style={[incomeFormStyles.segment, { backgroundColor: isDark ? "rgba(118,118,128,0.24)" : "rgba(118,118,128,0.12)" }]}>
            {options.map((o) => {
                const active = value === o.value;
                return (
                    <Pressable
                        key={o.value}
                        disabled={disabled}
                        onPress={() => onChange(o.value)}
                        style={[
                            incomeFormStyles.segItem,
                            active
                                ? {
                                      backgroundColor: isDark ? "rgba(255,255,255,0.20)" : "#FFFFFF",
                                      borderWidth: StyleSheet.hairlineWidth,
                                      borderColor: isDark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.08)",
                                  }
                                : null,
                        ]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                    >
                        <Text style={[active ? typography.footnoteEmphasized : typography.footnote, { color: T.text }]}>{o.label}</Text>
                    </Pressable>
                );
            })}
        </View>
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

export default function AddIncomeModal({ open, onClose }: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);

    const add = useAddIncome();
    const saving = add.isPending;

    const emptyForm = useMemo<FormState>(
        () => ({ name: "", amount: "", date: ymdToday(), notes: "" }),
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
        setForm(emptyForm);
        setShowErrors(false);
        setError(null);
    }, [open, emptyForm]);

    const dirty = JSON.stringify(form) !== JSON.stringify(emptyForm);

    function set<K extends keyof FormState>(field: K, value: FormState[K]) {
        setForm((prev) => ({ ...prev, [field]: value }));
    }

    const errors = validateIncome(form);
    const shown: Errors = showErrors ? errors : {};
    const ahead = form.date > ymdToday();

    function requestClose() {
        if (saving) return;
        if (!dirty) {
            onClose();
            return;
        }
        Alert.alert("Discard this money?", "What you've entered will be lost.", [
            { text: "Keep editing", style: "cancel" },
            { text: "Discard", style: "destructive", onPress: onClose },
        ]);
    }

    function handleSave() {
        setError(null);
        const e = validateIncome(form);
        if (Object.keys(e).length) {
            setShowErrors(true);
            scrollRef.current?.scrollTo({ y: 0, animated: true });
            return;
        }
        const payload: AddIncomePayload = {
            name: form.name.trim(),
            amount: Number(form.amount),
            date: new Date(form.date).toISOString(),
            notes: form.notes.trim() || undefined,
        };
        add.mutate(payload, {
            onSuccess: () => onClose(),
            onError: (err: any) => setError(err?.response?.data?.message || err?.message || "Couldn't add it. Try again."),
        });
    }

    return (
        <Modal visible={open} animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal={!dirty && !saving} onRequestClose={requestClose}>
            <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
                <View style={[styles.modal, { backgroundColor: T.page }]}>
                    <SheetHeader title="One-off money" onClose={requestClose} onSave={handleSave} saving={saving} isDark={isDark} T={T} />

                    <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                        <SectionHeader title="MONEY" T={T} />
                        <NameAmountCard
                            name={form.name}
                            amount={form.amount}
                            onName={(v) => set("name", v)}
                            onAmount={(v) => set("amount", v)}
                            namePlaceholder="Name, like Tax refund"
                            errors={shown}
                            disabled={saving}
                            T={T}
                        />

                        <SectionHeader title="WHEN" T={T} />
                        <View style={[styles.card, { backgroundColor: T.card }]}>
                            <DateRow label="Date" valueYmd={form.date} onChangeYmd={(v) => set("date", v)} disabled={saving} isDark={isDark} T={T} />
                        </View>
                        <Text style={[typography.footnote, incomeFormStyles.footnote, { color: T.muted }]}>
                            {ahead
                                ? "Still to come. On that day you'll be asked if it arrived."
                                : "You've got it. For pay that comes regularly, set up a pay instead."}
                        </Text>

                        <SectionHeader title="NOTES" T={T} />
                        <NotesCard value={form.notes} onChange={(v) => set("notes", v)} disabled={saving} T={T} placeholder="Like Birthday money from Mum (optional)" />

                        <ErrorCard message={error} T={T} />
                    </ScrollView>
                </View>
            </KeyboardAvoidingView>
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
