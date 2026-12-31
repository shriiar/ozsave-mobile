// src/modules/user/LeaveChecklistModal.tsx
// "Before you can leave" checklist: every step still to do, all at once, instead of refusing one
// reason at a time. Done steps are ticked; each open step has a button to the screen that fixes it.
// Under the steps, a "Good to know" box says what happens to money still owed (it becomes loans) and to
// loans with housemates (a copy each): nothing to do about those, so they aren't numbered steps.
import React from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@/src/components/Icon";
import { router } from "expo-router";
import { useTheme } from "../../context/ThemeContext";
import { useTokens } from "../cost/AddCostModal";
import { typography } from "../../theme/typography";
import type { LeaveStep } from "./api";

const SUCCESS = "#34C759";

// Where each step gets fixed
const ACTIONS: Record<LeaveStep["key"], { label: string; href: string }> = {
    settle: { label: "Settle up on Dashboard", href: "/(user)/dashboard" },
    bills: { label: "Open Bills", href: "/(user)/billing" },
    admin: { label: "Pick a new admin", href: "/profile/house" },
};

const joinNames = (names: string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/**
 * For the Leave / Remove confirmation: what's still owed becomes loans, and loans with housemates split into a
 * copy each. `who` is null for you leaving, or the first name of the person being removed. Empty when neither.
 */
export function exitLoansText(check: { toLoans?: string[]; loansSplit?: string[] }, who: string | null) {
    const owed = check.toLoans ?? [];
    const split = check.loansSplit ?? [];
    if (!owed.length && !split.length) return "";
    let text = "";
    if (owed.length) text += `\n\nWhat's still owed becomes loans, so it can be paid back over time:\n${owed.map((l) => `• ${l}`).join("\n")}`;
    if (split.length) {
        text += who
            ? `\n\n${who}'s loans with ${joinNames(split)} split: they each keep their own copy.`
            : `\n\nYour loans with ${joinNames(split)} split: you each keep your own copy and update it yourselves.`;
    }
    text += who ? `\n\nThey'll find them under Loans on their Dashboard.` : `\n\nYou'll find them under Loans on your Dashboard.`;
    return text;
}

export function LeaveChecklistModal({
    open,
    onClose,
    check,
    title,
    retry = "Leave house",
    noAction = [],
    who = null,
}: {
    open: boolean;
    onClose: () => void;
    check: { steps: LeaveStep[]; toLoans?: string[]; loansSplit?: string[] } | null;
    /** null for you leaving; the first name of the person being removed */
    who?: string | null;
    /** e.g. "Before you can leave Home" */
    title: string;
    /** What to tap once everything is ticked, e.g. "Leave house" */
    retry?: string;
    /** Steps that get no button (the admin can't settle up for someone else) */
    noAction?: LeaveStep["key"][];
}) {
    const { resolvedTheme } = useTheme();
    const T = useTokens(resolvedTheme === "dark");
    const steps = check?.steps ?? [];
    const left = steps.filter((s) => !s.done).length;
    const owed = check?.toLoans ?? [];
    const split = check?.loansSplit ?? [];

    function go(href: string) {
        onClose();
        // navigate, not push: if that page is already open (the House page), go back to it instead of opening it twice
        router.navigate(href as any);
    }

    return (
        <Modal transparent visible={open} animationType="fade" onRequestClose={onClose}>
            <Pressable style={styles.backdrop} onPress={onClose}>
                <Pressable style={[styles.sheet, { backgroundColor: T.card }]} onPress={() => {}}>
                    <View style={styles.header}>
                        <Text style={[typography.headline, { color: T.text, flex: 1 }]}>{title}</Text>
                        <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
                            <Ionicons name="close" size={22} color={T.muted} />
                        </Pressable>
                    </View>
                    <Text style={[typography.footnote, { color: T.muted }]}>
                        {left === 1 ? "1 thing is left to do." : `${left} things are left to do.`} Once they're all ticked,
                        tap {retry} again.
                    </Text>

                    <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 10 }} bounces={false}>
                        {steps.map((step, i) => (
                            <View key={step.key} style={[styles.step, { backgroundColor: T.chip }]}>
                                <View style={styles.stepTop}>
                                    {step.done ? (
                                        <Ionicons name="checkmark-circle" size={24} color={SUCCESS} />
                                    ) : (
                                        <View style={[styles.num, { backgroundColor: T.accent }]}>
                                            <Text style={[typography.footnoteEmphasized, { color: "#fff" }]}>{i + 1}</Text>
                                        </View>
                                    )}
                                    <Text
                                        style={[
                                            typography.body,
                                            { color: step.done ? T.muted : T.text, flex: 1 },
                                            step.done ? { textDecorationLine: "line-through" } : null,
                                        ]}
                                    >
                                        {step.title}
                                    </Text>
                                </View>

                                {!step.done && step.items.length ? (
                                    <View style={styles.items}>
                                        {step.items.map((item) => (
                                            <Text key={item} style={[typography.footnote, { color: T.muted }]}>
                                                • {item}
                                            </Text>
                                        ))}
                                    </View>
                                ) : null}

                                {!step.done && !noAction.includes(step.key) ? (
                                    <Pressable
                                        onPress={() => go(ACTIONS[step.key].href)}
                                        accessibilityRole="button"
                                        style={({ pressed }) => [styles.action, { opacity: pressed ? 0.6 : 1 }]}
                                    >
                                        <Text style={[typography.subheadlineEmphasized ?? typography.subheadline, { color: T.accent }]}>
                                            {ACTIONS[step.key].label}
                                        </Text>
                                        <Ionicons name="chevron-forward" size={16} color={T.accent} />
                                    </Pressable>
                                ) : null}
                            </View>
                        ))}

                        {owed.length || split.length ? (
                            <View style={[styles.step, { backgroundColor: T.chip }]}>
                                <View style={styles.stepTop}>
                                    <Ionicons name="information-circle" size={24} color={T.muted} />
                                    <Text style={[typography.body, { color: T.text, flex: 1 }]}>
                                        {owed.length ? "What's still owed becomes loans" : who ? `${who}'s loans split` : "Your loans split"}
                                    </Text>
                                </View>
                                <View style={styles.items}>
                                    {owed.map((item) => (
                                        <Text key={item} style={[typography.footnote, { color: T.muted }]}>
                                            • {item}
                                        </Text>
                                    ))}
                                    {split.length ? (
                                        <Text style={[typography.footnote, { color: T.muted }]}>
                                            {who
                                                ? `${owed.length ? `${who}'s loans` : "Loans"} with ${joinNames(split)} split: they each keep their own copy.`
                                                : `${owed.length ? "Your loans" : "Loans"} with ${joinNames(split)} split: you each keep your own copy.`}
                                        </Text>
                                    ) : null}
                                    <Text style={[typography.footnote, { color: T.muted }]}>
                                        Nothing to do here: it happens when {who ? `${who} is removed` : "you leave"}, so it can be paid back over time. {who ? "They'll" : "You'll"} find {owed.length + split.length === 1 ? "it" : "them"} under Loans on the Dashboard.
                                    </Text>
                                </View>
                            </View>
                        ) : null}
                    </ScrollView>

                    <Pressable
                        onPress={onClose}
                        accessibilityRole="button"
                        style={({ pressed }) => [styles.done, { backgroundColor: T.chip, opacity: pressed ? 0.7 : 1 }]}
                    >
                        <Text style={[typography.headline, { color: T.text }]}>OK</Text>
                    </Pressable>
                </Pressable>
            </Pressable>
        </Modal>
    );
}

const styles = StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", padding: 20 },
    sheet: { borderRadius: 20, padding: 18, gap: 12 },
    header: { flexDirection: "row", alignItems: "center", gap: 12 },
    step: { borderRadius: 14, padding: 14, gap: 8 },
    stepTop: { flexDirection: "row", alignItems: "center", gap: 10 },
    num: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
    items: { gap: 4, paddingLeft: 34 },
    action: { flexDirection: "row", alignItems: "center", gap: 2, paddingLeft: 34, paddingTop: 2 },
    done: { height: 48, borderRadius: 14, alignItems: "center", justifyContent: "center", marginTop: 2 },
});
