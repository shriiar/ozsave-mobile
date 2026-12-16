// src/modules/goals/UpdateHaveModal.tsx
// "Update what I have" for one goal: the only thing you ever type after setting a goal. There's no
// "add money": the app keeps track from income you confirm, bills and costs. This is for when its number
// is off (say you spent cash you didn't log). What you type becomes the new starting point.
import React, { useEffect, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Text, View } from "react-native";
import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { SectionHeader, costFormStyles as styles, useTokens } from "../cost/AddCostModal";
import { ErrorCard, SheetHeader, incomeFormStyles as local } from "../income/AddIncomeModal";
import { useSetSaved, type Goal } from "./api";
import { moneyShort } from "./format";
import { AmountRow } from "./GoalModal";

export default function UpdateHaveModal({ goal, onClose }: { goal: Goal | null; onClose: () => void }) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const setSaved = useSetSaved();
    const saving = setSaved.isPending;

    const [amount, setAmount] = useState("");
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!goal) return;
        setAmount("");
        setError(null);
    }, [goal?._id]);

    if (!goal) return null;
    const value = Number(amount || 0);

    function handleSave() {
        if (!goal) return;
        setError(null);
        if (amount === "" || !(value >= 0)) return setError("Enter how much you have for this goal now.");
        setSaved.mutate(
            { id: goal._id, amount: value },
            { onSuccess: onClose, onError: (err: any) => setError(err?.response?.data?.message || err?.message || "Something went wrong. Try again.") },
        );
    }

    return (
        <Modal visible={!!goal} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
            <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
                <View style={[styles.modal, { backgroundColor: T.page }]}>
                    <SheetHeader title="What I have" onClose={onClose} onSave={handleSave} saving={saving} isDark={isDark} T={T} />
                    <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                        <Text style={[typography.subheadline, { color: T.muted, marginHorizontal: 16, marginBottom: 4 }]}>
                            {goal.name}: the app thinks you have {moneyShort(goal.saved)} of {moneyShort(goal.target)}.
                        </Text>

                        <SectionHeader title="HOW MUCH YOU HAVE FOR IT NOW" T={T} />
                        <AmountRow label="Have now" value={amount} onChange={setAmount} disabled={saving} T={T} autoFocus />
                        <Text style={[typography.footnote, local.footnote, { color: T.muted, marginTop: 2 }]}>
                            {amount
                                ? `It'll show ${moneyShort(Math.max(0, value))} of ${moneyShort(goal.target)}, and keep track from there.`
                                : "Use this if the app's number is off. From then on it goes up with income you confirm, and down with bills and costs."}
                        </Text>

                        <ErrorCard message={error} title="Couldn't save" T={T} />
                    </ScrollView>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}
