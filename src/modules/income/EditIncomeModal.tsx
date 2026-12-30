// src/modules/income/EditIncomeModal.tsx
//
// Edit one income (a received payday, one-off money, or money still to come):
//   name, amount   ·   date   ·   notes
// Whether it's received doesn't change here: waiting ones are confirmed from their card.
// Opened from a list row, it fills in straight from the row (it has everything the form needs) instead of
// loading. Save closes it at once: the list shows the change, and the server saves behind it.
import React, { useRef, useState } from "react";
import { confirmSheet } from "@/src/lib/confirmSheet";
import { tapSuccess } from "@/src/lib/haptics";
import { afterSheetGone } from "@/src/lib/optimisticSave";
import { Modal, View, Text, ScrollView, Platform, KeyboardAvoidingView, ActivityIndicator, Alert } from "react-native";
import { Ionicons } from "@/src/components/Icon";
import { useQuery } from "@tanstack/react-query";

import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { IncomeApi } from "./api";
import { useUpdateIncome } from "./hooks/useIncomeApi";
import { DateRow, SectionHeader, costFormStyles as styles, useTokens, ymdFromDate, ymdToday } from "../cost/AddCostModal";
import { ErrorCard, NameAmountCard, NotesCard, SheetHeader, incomeFormStyles as local, validateIncome } from "./AddIncomeModal";
import { SheetFormFade, SheetLoading } from "../../components/SheetLoading";

type Props = {
    open: boolean;
    incomeId: string | null;
    onClose: () => void;
    /** The income as the list (or "coming up") shows it: the form fills in from it without loading */
    seed?: IncomeSeed | null;
    /** Try again after a failed save: opens with what was entered */
    draft?: EditIncomeDraft | null;
    /** A save that failed (after the sheet has gone): the list is already back as it was */
    onSaveFailed?: (failure: EditIncomeFailure) => void;
};

/** What the form needs from an income: every list row has it */
export type IncomeSeed = { name: string; amount: number; date: string; notes?: string | null; status: string; pay?: string | null };
export type EditIncomeDraft = { form: FormState; seed: IncomeSeed };
export type EditIncomeFailure = { id: string; name: string; draft: EditIncomeDraft; error: unknown };

type FormState = {
    name: string;
    amount: string;
    date: string; // YYYY-MM-DD
    notes: string;
};

const EMPTY: FormState = { name: "", amount: "", date: ymdToday(), notes: "" };

function formFrom(i: { name?: string; amount?: number; date?: string; notes?: string | null }): FormState {
    return {
        name: i.name ?? "",
        amount: i.amount != null && Number.isFinite(i.amount) ? Number(i.amount).toFixed(2) : "",
        date: i.date ? ymdFromDate(new Date(i.date)) : ymdToday(), // local day, not UTC
        notes: i.notes ?? "",
    };
}

export default function EditIncomeModal({ open, incomeId, onClose, seed: seedProp, draft, onSaveFailed }: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);

    const update = useUpdateIncome();
    // The sheet closes the moment Save is tapped, so it never waits here
    const saving = false;
    // A draft (Try again) carries the row it was opened from
    const seed = draft?.seed ?? seedProp ?? null;

    const [form, setForm] = useState<FormState>(EMPTY);
    const [initialForm, setInitialForm] = useState<FormState>(EMPTY);
    const [showErrors, setShowErrors] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const scrollRef = useRef<ScrollView>(null);

    const { data: fetched, isLoading, isError } = useQuery({
        queryKey: ["income", incomeId],
        // Only when there's no row to fill in from
        enabled: open && !!incomeId && !seed,
        queryFn: async () => {
            if (!incomeId) throw new Error("Missing incomeId");
            return IncomeApi.getSingleIncome(incomeId);
        },
        staleTime: 0,
        gcTime: 0,
    });
    // Ready once the form has been filled from this income (not just when it arrives)
    const [ready, setReady] = useState(false);
    const loading = !isError && (!ready || (!seed && isLoading));
    const income: IncomeSeed | undefined = seed ?? fetched;

    // Opening: clear the last income straight away so it never flashes
    React.useEffect(() => {
        if (!open) return;
        setReady(false);
        setForm(EMPTY);
        setInitialForm(EMPTY);
        setShowErrors(false);
        setError(null);
    }, [open]);

    // The income is here (from the row, or loaded): fill the form once
    React.useEffect(() => {
        if (!open || !income || ready) return;
        const loaded = formFrom(income);
        setForm(draft?.form ?? loaded);
        setInitialForm(loaded);
        setReady(true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, income, ready]);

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
        confirmSheet({ title: "Discard changes?", message: "Your changes will be lost.", confirmText: "Discard", cancelText: "Keep editing", onConfirm: onClose });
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
        const name = form.name.trim();
        const payload = {
            name,
            amount: Number(form.amount),
            date: new Date(form.date).toISOString(),
            notes: form.notes.trim() || null,
        };
        const kept: EditIncomeDraft = { form, seed: income ?? { ...payload, status: "confirmed" } };
        const id = incomeId;
        const closedAt = Date.now();
        update.mutateAsync({ id, payload, name }).catch((error) => afterSheetGone(closedAt, () => onSaveFailed?.({ id, name, draft: kept, error })));
        // Shows straight away; the server saves behind it
        tapSuccess();
        onClose();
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
                        <SheetLoading label="Loading…" color={T.accent} textColor={T.muted} />
                    ) : (
                        <SheetFormFade>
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
                        </SheetFormFade>
                    )}
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}
