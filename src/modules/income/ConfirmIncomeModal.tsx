// src/modules/income/ConfirmIncomeModal.tsx
//
// "It arrived, but not quite as expected": another amount, another day, and a note.
// Saving marks it received.
import React, { useMemo, useState } from "react";
import { confirmSheet } from "@/src/lib/confirmSheet";
import { KeyboardDoneBar } from "@/src/components/KeyboardDoneBar";
import { tapSuccess } from "@/src/lib/haptics";
import { Modal, View, Text, ScrollView, Platform, KeyboardAvoidingView, Alert } from "react-native";

import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import type { WaitingIncome } from "./api";
import { useConfirmIncome } from "./hooks/useIncomeApi";
import { DateRow, FieldError, SectionHeader, Separator, costFormStyles as styles, useTokens, ymdToday } from "../cost/AddCostModal";
import { ErrorCard, NotesCard, SheetHeader, cleanAmount, incomeFormStyles as local } from "./AddIncomeModal";
import { money } from "./IncomeTop";
import { TextInput } from "react-native";
import { dayName } from "./PayModal";

/** Its own name, so another sheet closing never takes this one's Done button away */
const DONE_BAR = "done-bar-ConfirmIncomeModal";

type Props = { item: WaitingIncome | null; onClose: () => void; onDone?: (item: WaitingIncome) => void };

export default function ConfirmIncomeModal({ item, onClose, onDone }: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const confirm = useConfirmIncome();
    const saving = confirm.isPending;
    const open = !!item;

    const today = ymdToday();
    const initial = useMemo(
        () => ({
            // empty = the expected amount (shown faintly), so typing a new one never adds to it
            amount: "",
            date: item ? (item.date > today ? today : item.date) : today,
            notes: item?.notes ?? "",
        }),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [item?._id]
    );
    const [form, setForm] = useState(initial);
    const [error, setError] = useState<string | null>(null);
    const [showErrors, setShowErrors] = useState(false);
    React.useEffect(() => {
        if (!open) return;
        setForm(initial);
        setError(null);
        setShowErrors(false);
    }, [open, initial]);

    const dirty = JSON.stringify(form) !== JSON.stringify(initial);
    const amountError = form.amount !== "" && !(Number(form.amount) > 0) ? "Enter what arrived, or leave it empty for the usual amount." : undefined;

    function requestClose() {
        if (saving) return;
        if (!dirty) return onClose();
        confirmSheet({ title: "Discard changes?", message: "It stays waiting to be confirmed.", confirmText: "Discard", cancelText: "Keep editing", onConfirm: onClose });
    }

    function save() {
        if (!item?._id) return;
        setError(null);
        if (amountError) return setShowErrors(true);
        confirm.mutate(
            { id: item._id, amount: form.amount === "" ? undefined : Number(form.amount), date: form.date, notes: form.notes.trim() || null },
            {
                onSuccess: () => {
                    tapSuccess();
                    onDone?.(item);
                    onClose();
                },
                onError: (err: any) => setError(err?.response?.data?.message || err?.message || "Couldn't save. Try again."),
            }
        );
    }

    return (
        <Modal visible={open} animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal={!dirty && !saving} onRequestClose={requestClose}>
            <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
                <View style={[styles.modal, { backgroundColor: T.page }]}>
                    <SheetHeader title="What arrived?" onClose={requestClose} onSave={save} saving={saving} saveLabel="Received" isDark={isDark} T={T} />
                    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                        {item ? (
                            <Text style={[typography.subheadline, { color: T.muted, marginHorizontal: 16, marginBottom: 4 }]}>
                                {item.name} · due {dayName(item.payday ?? item.date)} · {money(item.amount)} expected
                            </Text>
                        ) : null}
                        <SectionHeader title="WHAT CAME IN" T={T} />
                        <View style={[styles.card, { backgroundColor: T.card }, showErrors && amountError ? { borderWidth: 1, borderColor: T.dangerSoft } : null]}>
                            <View style={styles.row}>
                                <Text style={[styles.rowLabel, { color: T.text }]}>Amount</Text>
                                <View style={styles.amountWrap}>
                                    <Text style={[typography.body, { color: T.text }]}>$</Text>
                                    <TextInput
                                        value={form.amount}
                                        onChangeText={(v) => setForm((p) => ({ ...p, amount: cleanAmount(v) }))}
                                        placeholder={item ? Number(item.amount).toFixed(2) : "0.00"}
                                        placeholderTextColor={T.muted}
                                        keyboardType="decimal-pad"
                                        inputAccessoryViewID={DONE_BAR}
                                        editable={!saving}
                                        style={[styles.amountInput, { color: T.text }]}
                                    />
                                </View>
                            </View>
                            <FieldError message={showErrors ? amountError : undefined} T={T} style={{ paddingTop: 0 }} />
                            <Separator T={T} />
                            <DateRow label="Arrived on" valueYmd={form.date} onChangeYmd={(v) => setForm((p) => ({ ...p, date: v }))} maximumYmd={today} disabled={saving} isDark={isDark} T={T} />
                        </View>
                        <Text style={[typography.footnote, local.footnote, { color: T.muted, marginTop: 2 }]}>
                            Leave the amount empty if it was the usual. Only this payday changes.
                        </Text>
                        <SectionHeader title="NOTE" T={T} />
                        <NotesCard value={form.notes} onChange={(v) => setForm((p) => ({ ...p, notes: v }))} disabled={saving} T={T} placeholder="Like Short week, off sick 2 days (optional)" />
                        <ErrorCard message={error} T={T} />
                    </ScrollView>
                </View>
            </KeyboardAvoidingView>
            <KeyboardDoneBar id={DONE_BAR} />
        </Modal>
    );
}
