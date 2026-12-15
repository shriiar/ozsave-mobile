// src/modules/goals/SavingsModal.tsx
// "Update savings" for one goal, two ways:
//   Add money     "I put $200 aside": added to what it shows now
//   Set the total "I've actually saved $1,150": replaces the estimate
// Either way the estimate starts again from today, so nothing is counted twice.
import React, { useEffect, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Text, View } from "react-native";
import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { SectionHeader, costFormStyles as styles, useTokens } from "../cost/AddCostModal";
import { ErrorCard, Segmented, SheetHeader, incomeFormStyles as local } from "../income/AddIncomeModal";
import { useAddMoney, useSetSaved, type Goal } from "./api";
import { moneyShort, shortDate } from "./format";
import { AmountRow } from "./GoalModal";

type Mode = "add" | "set";
const MODES: { value: Mode; label: string }[] = [
    { value: "add", label: "Add money" },
    { value: "set", label: "Set the total" },
];

export default function SavingsModal({ goal, onClose }: { goal: Goal | null; onClose: () => void }) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const addMoney = useAddMoney();
    const setSaved = useSetSaved();
    const saving = addMoney.isPending || setSaved.isPending;

    const [mode, setMode] = useState<Mode>("add");
    const [amount, setAmount] = useState("");
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!goal) return;
        setMode("add");
        setAmount("");
        setError(null);
    }, [goal?._id]);

    if (!goal) return null;
    const value = Number(amount || 0);
    const after = mode === "add" ? goal.saved + value : value;

    function handleSave() {
        if (!goal) return;
        setError(null);
        if (mode === "add" && !(value > 0)) return setError("Enter how much you put aside.");
        if (mode === "set" && !(value >= 0) ) return setError("Enter how much is set aside.");
        const fail = (err: any) => setError(err?.response?.data?.message || err?.message || "Something went wrong. Try again.");
        const m = mode === "add" ? addMoney : setSaved;
        m.mutate({ id: goal._id, amount: value }, { onSuccess: onClose, onError: fail });
    }

    return (
        <Modal visible={!!goal} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
            <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
                <View style={[styles.modal, { backgroundColor: T.page }]}>
                    <SheetHeader title={goal.name} onClose={onClose} onSave={handleSave} saving={saving} isDark={isDark} T={T} />
                    <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                        <Text style={[typography.subheadline, { color: T.muted, marginHorizontal: 16, marginBottom: 4 }]}>
                            Now showing {moneyShort(goal.saved)} set aside
                            {goal.savedEstimated > 0 ? `, ${moneyShort(goal.savedEstimated)} of it estimated from what you had left since ${shortDate(goal.checkpoint)}` : ""}.
                        </Text>

                        <View style={[styles.card, { backgroundColor: T.card }]}>
                            <View style={local.switchWrap}>
                                <Segmented value={mode} options={MODES} onChange={(v) => { setMode(v); setAmount(""); setError(null); }} disabled={saving} isDark={isDark} T={T} />
                            </View>
                        </View>

                        <SectionHeader title={mode === "add" ? "HOW MUCH YOU PUT ASIDE" : "HOW MUCH IS SET ASIDE NOW"} T={T} />
                        <AmountRow label="Amount" value={amount} onChange={setAmount} disabled={saving} T={T} autoFocus />
                        <Text style={[typography.footnote, local.footnote, { color: T.muted, marginTop: 2 }]}>
                            {amount
                                ? `It'll show ${moneyShort(Math.max(0, after))} of ${moneyShort(goal.target)}.`
                                : mode === "add"
                                  ? "Added to what it shows now."
                                  : "Use this if the estimate is off. It replaces it."}
                        </Text>

                        <ErrorCard message={error} title="Couldn't save" T={T} />
                    </ScrollView>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}
