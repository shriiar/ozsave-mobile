// src/modules/income/EditIncomeModal.tsx
//
// Edit one income (a received payday, one-off money, or money still to come):
//   name, amount   ·   date   ·   notes
// Whether it's received doesn't change here: waiting ones are confirmed from their card.
import React, { useRef, useState } from "react";
import { Modal, View, Text, ScrollView, Platform, KeyboardAvoidingView, ActivityIndicator, Alert } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";

import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { IncomeApi, type FullIncome } from "./api";
import { useUpdateIncome } from "./hooks/useIncomeApi";
import { DateRow, SectionHeader, costFormStyles as styles, useTokens, ymdFromDate, ymdToday } from "../cost/AddCostModal";
import { ErrorCard, NameAmountCard, NotesCard, SheetHeader, incomeFormStyles as local, validateIncome } from "./AddIncomeModal";

type Props = {
    open: boolean;
    incomeId: string | null;
    onClose: () => void;
};

type FormState = {
    name: string;
    amount: string;
    date: string; // YYYY-MM-DD
    notes: string;
};

const EMPTY: FormState = { name: "", amount: "", date: ymdToday(), notes: "" };

export default function EditIncomeModal({ open, incomeId, onClose }: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);

    const update = useUpdateIncome();
    const saving = update.isPending;

    const [form, setForm] = useState<FormState>(EMPTY);
    const [initialForm, setInitialForm] = useState<FormState>(EMPTY);
    const [showErrors, setShowErrors] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const scrollRef = useRef<ScrollView>(null);

    const { data: income, isLoading, isError } = useQuery({
        queryKey: ["income", incomeId],
        enabled: open && !!incomeId,
        queryFn: async () => {
            if (!incomeId) throw new Error("Missing incomeId");
            return IncomeApi.getSingleIncome(incomeId);
        },
        staleTime: 0,
        gcTime: 0,
    });
    const loading = !isError && (isLoading || (!income && !!incomeId));

    // Opening: clear the last income straight away so it never flashes
    React.useEffect(() => {
        if (!open) return;
        setForm(EMPTY);
        setInitialForm(EMPTY);
        setShowErrors(false);
        setError(null);
    }, [open]);

    // The income arrived: fill the form once
    React.useEffect(() => {
        if (!open || !income) return;
        const i: FullIncome = income;
        const loaded: FormState = {
            name: i.name ?? "",
            amount: i.amount != null && Number.isFinite(i.amount) ? Number(i.amount).toFixed(2) : "",
            date: i.date ? ymdFromDate(new Date(i.date)) : ymdToday(), // local day, not UTC
            notes: i.notes ?? "",
        };
        setForm(loaded);
        setInitialForm(loaded);
    }, [open, income]);

    function set<K extends keyof FormState>(field: K, value: FormState[K]) {
        setForm((prev) => ({ ...prev, [field]: value }));
    }

    const dirty = JSON.stringify(form) !== JSON.stringify(initialForm);
    const errors = validateIncome(form);
    const shown = showErrors ? errors : {};
    const waiting = income?.status === "pending";
    const received = !waiting;

    function requestClose() {
        if (saving) return;
        if (!dirty) {
            onClose();
            return;
        }
        Alert.alert("Discard changes?", "Your changes will be lost.", [
            { text: "Keep editing", style: "cancel" },
            { text: "Discard", style: "destructive", onPress: onClose },
        ]);
    }

    function handleSave() {
        if (!incomeId || loading) return;
        setError(null);
        if (!dirty) {
            onClose();
            return;
        }
        const e = validateIncome(form);
        if (Object.keys(e).length) {
            setShowErrors(true);
            scrollRef.current?.scrollTo({ y: 0, animated: true });
            return;
        }
        if (received && form.date > ymdToday()) {
            setError("Money you've received can't be dated in the future.");
            return;
        }
        update.mutate(
            {
                id: incomeId,
                payload: {
                    name: form.name.trim(),
                    amount: Number(form.amount),
                    date: new Date(form.date).toISOString(),
                    notes: form.notes.trim() || null,
                },
            },
            {
                onSuccess: () => onClose(),
                onError: (err: any) => setError(err?.response?.data?.message || err?.message || "Couldn't save. Try again."),
            }
        );
    }

    const busy = saving || loading;
    const fromPay = !!income?.pay;

    return (
        <Modal visible={open} animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal={!dirty && !saving} onRequestClose={requestClose}>
            <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
                <View style={[styles.modal, { backgroundColor: T.page }]}>
                    <SheetHeader title="Edit income" onClose={requestClose} onSave={handleSave} saving={saving} saveDisabled={busy || isError} isDark={isDark} T={T} />

                    {isError ? (
                        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 32 }}>
                            <Ionicons name="alert-circle-outline" size={28} color={T.muted} />
                            <Text style={[typography.subheadline, { color: T.muted, textAlign: "center" }]}>Couldn't load this. Close and try again.</Text>
                        </View>
                    ) : loading ? (
                        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 10 }}>
                            <ActivityIndicator color={T.accent} />
                            <Text style={[typography.footnote, { color: T.muted }]}>Loading…</Text>
                        </View>
                    ) : (
                        <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                            <SectionHeader title="MONEY" T={T} />
                            <NameAmountCard
                                name={form.name}
                                amount={form.amount}
                                onName={(v) => set("name", v)}
                                onAmount={(v) => set("amount", v)}
                                namePlaceholder="Name"
                                errors={shown}
                                disabled={saving}
                                T={T}
                            />

                            <SectionHeader title="WHEN" T={T} />
                            <View style={[styles.card, { backgroundColor: T.card }]}>
                                <DateRow label="Date" valueYmd={form.date} onChangeYmd={(v) => set("date", v)} disabled={saving} isDark={isDark} T={T} />
                            </View>
                            <Text style={[typography.footnote, local.footnote, { color: T.muted }]}>
                                {waiting
                                    ? "Not received yet. Confirm it from its card on the Income tab when it arrives."
                                    : fromPay
                                      ? "Received, from one of your pays."
                                      : "Received."}
                            </Text>

                            <SectionHeader title="NOTES" T={T} />
                            <NotesCard value={form.notes} onChange={(v) => set("notes", v)} disabled={saving} T={T} />

                            <ErrorCard message={error} T={T} />
                        </ScrollView>
                    )}
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}
