// src/modules/income/PayModal.tsx
//
// Set up a pay once ("Woolworths, about $1,800, every fortnight, next payday Thu 18 Dec"),
// or change, stop, restart or delete one. Each payday then shows up on the Income tab
// asking "did it arrive?".
import React, { useMemo, useRef, useState } from "react";
import { confirmSheet } from "@/src/lib/confirmSheet";
import { tapSuccess, tapRemove } from "@/src/lib/haptics";
import { Modal, View, Text, Pressable, ScrollView, Platform, KeyboardAvoidingView, Alert, ActivityIndicator } from "react-native";

import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import type { Pay, PayFrequency } from "./api";
import { useAddPay, useDeletePay, useEditPay, useResumePay, useStopPay } from "./hooks/useIncomeApi";
import { DateRow, SectionHeader, Separator, costFormStyles as styles, useTokens, ymdToday } from "../cost/AddCostModal";
import { ErrorCard, NameAmountCard, NotesCard, Segmented, SheetHeader, incomeFormStyles as local, validateIncome } from "./AddIncomeModal";
import { useHeldWhileClosing } from "../../lib/useHeldWhileClosing";

type Props = {
    open: boolean;
    /** null = set up a new pay */
    pay: Pay | null;
    onClose: () => void;
};

type FormState = {
    name: string;
    amount: string;
    frequency: PayFrequency;
    nextPayday: string;
    notes: string;
};

export const FREQUENCIES: { value: PayFrequency; label: string }[] = [
    { value: "weekly", label: "Weekly" },
    { value: "fortnightly", label: "Fortnightly" },
    { value: "monthly", label: "Monthly" },
];

export const EVERY: Record<PayFrequency, string> = { weekly: "every week", fortnightly: "every fortnight", monthly: "every month" };
export const PER: Record<PayFrequency, string> = { weekly: "a week", fortnightly: "a fortnight", monthly: "a month" };

/** "Thu 18 Dec" */
export function dayName(ymd: string) {
    const [y, m, d] = ymd.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    const sameYear = y === new Date().getFullYear();
    return date.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) }).replace(",", "");
}

export default function PayModal({ open, pay: payProp, onClose }: Props) {
    // Keep showing this pay while the sheet slides away (it would turn into a new pay otherwise)
    const pay = useHeldWhileClosing(open, payProp);
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);

    const add = useAddPay();
    const edit = useEditPay();
    const stop = useStopPay();
    const resume = useResumePay();
    const del = useDeletePay();
    const saving = add.isPending || edit.isPending || stop.isPending || resume.isPending || del.isPending;

    const initial = useMemo<FormState>(
        () =>
            pay
                ? {
                      name: pay.name,
                      amount: Number(pay.amount).toFixed(2),
                      frequency: pay.frequency,
                      nextPayday: pay.nextPayday ?? ymdToday(),
                      notes: pay.notes ?? "",
                  }
                : { name: "", amount: "", frequency: "fortnightly", nextPayday: ymdToday(), notes: "" },
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [open, pay?._id]
    );
    const [form, setForm] = useState<FormState>(initial);
    const [showErrors, setShowErrors] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const scrollRef = useRef<ScrollView>(null);

    React.useEffect(() => {
        if (!open) return;
        setForm(initial);
        setShowErrors(false);
        setError(null);
    }, [open, initial]);

    const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((p) => ({ ...p, [k]: v }));
    const dirty = JSON.stringify(form) !== JSON.stringify(initial);
    const errors = validateIncome(form);
    const shown = showErrors ? errors : {};
    const stopped = !!pay?.stopped;
    const fail = (err: any) => setError(err?.response?.data?.message || err?.message || "Something went wrong. Try again.");

    function requestClose() {
        if (saving) return;
        if (!dirty) return onClose();
        confirmSheet({ title: pay ? "Discard changes?" : "Discard this pay?", message: "What you've entered will be lost.", confirmText: "Discard", cancelText: "Keep editing", onConfirm: onClose });
    }

    function handleSave() {
        setError(null);
        if (Object.keys(errors).length) {
            setShowErrors(true);
            scrollRef.current?.scrollTo({ y: 0, animated: true });
            return;
        }
        if (!stopped && form.nextPayday < ymdToday()) {
            setError("The next payday can't be in the past.");
            return;
        }
        const common = { name: form.name.trim(), amount: Number(form.amount), notes: form.notes.trim() || null };
        if (!pay) {
            add.mutate({ ...common, frequency: form.frequency, nextPayday: form.nextPayday }, { onSuccess: () => { tapSuccess(); onClose(); }, onError: fail });
            return;
        }
        if (!dirty) return onClose();
        const scheduleChanged = form.frequency !== initial.frequency || form.nextPayday !== initial.nextPayday;
        edit.mutate(
            { id: pay._id, payload: { ...common, ...(scheduleChanged && !stopped ? { frequency: form.frequency, nextPayday: form.nextPayday } : {}) } },
            { onSuccess: () => { tapSuccess(); onClose(); }, onError: fail }
        );
    }

    function handleStop() {
        if (!pay) return;
        confirmSheet({ title: `Stop ${pay.name}?`, message: "No more paydays after today. Everything so far stays.", confirmText: "Stop pay", onConfirm: () => stop.mutate(pay._id, { onSuccess: () => { tapRemove(); onClose(); }, onError: fail }) });
    }

    function handleResume() {
        if (!pay) return;
        if (form.nextPayday < ymdToday()) {
            setError("Pick a next payday from today on.");
            return;
        }
        resume.mutate({ id: pay._id, nextPayday: form.nextPayday }, { onSuccess: () => { tapSuccess(); onClose(); }, onError: fail });
    }

    function handleDelete() {
        if (!pay) return;
        confirmSheet({ title: `Delete ${pay.name}?`, message: "Pay you've already received stays in your income. Paydays you haven't confirmed are removed.", confirmText: "Delete", onConfirm: () => del.mutate(pay._id, { onSuccess: () => { tapRemove(); onClose(); }, onError: fail }) });
    }

    return (
        <Modal visible={open} animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal={!dirty && !saving} onRequestClose={requestClose}>
            <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
                <View style={[styles.modal, { backgroundColor: T.page }]}>
                    <SheetHeader title={pay ? "Your pay" : "Set up your pay"} onClose={requestClose} onSave={handleSave} saving={add.isPending || edit.isPending} isDark={isDark} T={T} />

                    <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                        {!pay ? (
                            <Text style={[typography.subheadline, { color: T.muted, marginHorizontal: 16, marginBottom: 4 }]}>
                                Tell us once. On each payday we'll ask if it arrived, so you don't have to add it every time.
                            </Text>
                        ) : null}

                        <SectionHeader title="PAY" T={T} />
                        <NameAmountCard
                            name={form.name}
                            amount={form.amount}
                            onName={(v) => set("name", v)}
                            onAmount={(v) => set("amount", v)}
                            namePlaceholder="Name, like Woolworths"
                            amountLabel="About how much"
                            errors={shown}
                            disabled={saving}
                            T={T}
                        />
                        <Text style={[typography.footnote, local.footnote, { color: T.muted, marginTop: 2 }]}>
                            {pay ? "A new amount only changes paydays still to come." : "What usually lands in your bank. You can change it on any payday."}
                        </Text>

                        {stopped ? null : (
                            <>
                                <SectionHeader title="HOW OFTEN" T={T} />
                                <View style={[styles.card, { backgroundColor: T.card }]}>
                                    <View style={local.switchWrap}>
                                        <Segmented value={form.frequency} options={FREQUENCIES} onChange={(v) => set("frequency", v)} disabled={saving} isDark={isDark} T={T} />
                                    </View>
                                    <Separator T={T} />
                                    <DateRow label="Next payday" valueYmd={form.nextPayday} onChangeYmd={(v) => set("nextPayday", v)} minimumYmd={ymdToday()} disabled={saving} isDark={isDark} T={T} />
                                </View>
                                <Text style={[typography.footnote, local.footnote, { color: T.muted, marginTop: 2 }]}>
                                    Paid {EVERY[form.frequency]}, from {dayName(form.nextPayday)}.
                                </Text>
                            </>
                        )}

                        <SectionHeader title="NOTES" T={T} />
                        <NotesCard value={form.notes} onChange={(v) => set("notes", v)} disabled={saving} T={T} placeholder="Like Casual, rate goes up in March (optional)" />

                        {pay ? (
                            <>
                                {stopped ? (
                                    <>
                                        <SectionHeader title="START AGAIN" T={T} />
                                        <View style={[styles.card, { backgroundColor: T.card }]}>
                                            <DateRow label="Next payday" valueYmd={form.nextPayday} onChangeYmd={(v) => set("nextPayday", v)} minimumYmd={ymdToday()} disabled={saving} isDark={isDark} T={T} />
                                            <Separator T={T} />
                                            <ActionRow label={`Start again from ${dayName(form.nextPayday)}`} color={T.accent} onPress={handleResume} busy={resume.isPending} disabled={saving} T={T} />
                                        </View>
                                        <Text style={[typography.footnote, local.footnote, { color: T.muted, marginTop: 2 }]}>
                                            Stopped{pay.stoppedOn ? ` on ${dayName(pay.stoppedOn)}` : ""}. No paydays until you start it again.
                                        </Text>
                                    </>
                                ) : null}
                                <View style={[styles.card, { backgroundColor: T.card, marginTop: 12 }]}>
                                    {stopped ? null : (
                                        <>
                                            <ActionRow label="Stop this pay" color={T.danger} onPress={handleStop} busy={stop.isPending} disabled={saving} T={T} />
                                            <Separator T={T} />
                                        </>
                                    )}
                                    <ActionRow label="Delete pay" color={T.danger} onPress={handleDelete} busy={del.isPending} disabled={saving} T={T} />
                                </View>
                                <Text style={[typography.footnote, local.footnote, { color: T.muted, marginTop: 6 }]}>
                                    Stop it if you've left the job: no more paydays, history stays. Delete it if it was set up by mistake.
                                </Text>
                            </>
                        ) : null}

                        <ErrorCard message={error} title="Couldn't do that" T={T} />
                    </ScrollView>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}

function ActionRow({ label, color, onPress, busy, disabled, T }: { label: string; color: string; onPress: () => void; busy: boolean; disabled: boolean; T: ReturnType<typeof useTokens> }) {
    return (
        <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]} accessibilityRole="button">
            <Text style={[typography.body, { color, flex: 1 }]}>{label}</Text>
            {busy ? <ActivityIndicator size="small" color={T.muted} /> : null}
        </Pressable>
    );
}
