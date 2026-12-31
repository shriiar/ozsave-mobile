// src/modules/goals/GoalModal.tsx
// Set a goal ("MacBook, $2,000, by 1 March, I have $300 for it now"), or change or delete one.
// Editing also changes what you have for it ("Have now"): the app's number, which you can correct.
import React, { useMemo, useRef, useState } from "react";
import { confirmSheet } from "@/src/lib/confirmSheet";
import { KeyboardDoneBar } from "@/src/components/KeyboardDoneBar";
import { tapSuccess, tapRemove } from "@/src/lib/haptics";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@/src/components/Icon";
import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { DateRow, SectionHeader, costFormStyles as styles, useTokens, ymdToday, type Tokens } from "../cost/AddCostModal";
import { ErrorCard, NameAmountCard, SheetHeader, cleanAmount, incomeFormStyles as local, validateIncome } from "../income/AddIncomeModal";
import { useAddGoal, useDeleteGoal, useEditGoal, type Goal } from "./api";
import { GOAL_ICONS, moneyShort, nearDate } from "./format";
import { useHeldWhileClosing } from "../../lib/useHeldWhileClosing";
import { afterSheetGone, newClientId } from "../../lib/optimisticSave";

/** Its own name, so another sheet closing never takes this one's Done button away */
const DONE_BAR = "done-bar-GoalModal";

type FormState = { name: string; amount: string; deadline: string; saved: string; icon: string };

/**
 * What was in the sheet when Save was tapped: Try again opens the sheet with it. A new goal keeps the
 * phone's tag while nothing in it changes, so a save that did reach the server isn't added twice.
 */
export type GoalDraft = { form: FormState; clientId?: string; taggedAs?: string };

/** A goal save that didn't go through (the card has already gone back to how it was) */
export type GoalFailure = { goalId: string | null; name: string; draft: GoalDraft; error: unknown };

type Props = {
    open: boolean;
    /** null = a new goal */
    goal: Goal | null;
    onClose: () => void;
    /** Try again after a failed save: opens with what was typed then */
    draft?: GoalDraft | null;
    /** The save failed after the sheet closed (it closes at once and saves behind) */
    onSaveFailed?: (failure: GoalFailure) => void;
    /** Deleting failed after the sheet closed (the goal is back on the list) */
    onDeleteFailed?: (failure: { goalId: string; name: string; error: unknown }) => void;
};

export function addDaysYmd(ymd: string, days: number) {
    const [y, m, d] = ymd.split("-").map(Number);
    const dt = new Date(y, m - 1, d + days);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

export default function GoalModal({ open, goal: goalProp, onClose, draft, onSaveFailed, onDeleteFailed }: Props) {
    // Keep showing this goal while the sheet slides away (it would turn into "New goal" otherwise)
    const goal = useHeldWhileClosing(open, goalProp);
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const add = useAddGoal();
    const edit = useEditGoal();
    const del = useDeleteGoal();
    // The sheet closes as soon as Save is tapped; the goal changes on the page while it saves
    const saving = false;
    const tomorrow = addDaysYmd(ymdToday(), 1);

    const initial = useMemo<FormState>(
        () =>
            goal
                ? { name: goal.name, amount: Number(goal.target).toFixed(2), deadline: goal.deadline, saved: Number(goal.saved).toFixed(2), icon: goal.icon ?? "savings" }
                : { name: "", amount: "", deadline: addDaysYmd(ymdToday(), 90), saved: "", icon: "savings" },
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [open, goal?._id]
    );
    const [form, setForm] = useState<FormState>(initial);
    const [showErrors, setShowErrors] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const scrollRef = useRef<ScrollView>(null);

    React.useEffect(() => {
        if (!open) return;
        setForm(draft?.form ?? initial);
        setShowErrors(false);
        setError(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, initial]);

    const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((p) => ({ ...p, [k]: v }));
    const dirty = JSON.stringify(form) !== JSON.stringify(initial);
    const errors = validateIncome(form);
    const shown = showErrors ? errors : {};

    function requestClose() {
        if (saving) return;
        if (!dirty) return onClose();
        confirmSheet({ title: goal ? "Discard changes?" : "Discard this goal?", message: "What you've entered will be lost.", confirmText: "Discard", cancelText: "Keep editing", onConfirm: onClose });
    }

    function handleSave() {
        setError(null);
        if (Object.keys(errors).length) {
            setShowErrors(true);
            scrollRef.current?.scrollTo({ y: 0, animated: true });
            return;
        }
        if (form.deadline < tomorrow && (!goal || form.deadline !== goal.deadline)) {
            setError("Pick a date after today.");
            return;
        }
        const target = Number(form.amount);
        const saved = form.saved ? Number(form.saved) : 0;
        if (saved > target) {
            setError("What you have now can't be more than the goal. Raise the goal or lower what you have.");
            return;
        }
        const name = form.name.trim();
        // Closes now: the goal changes on the page straight away and saves behind it
        const closedAt = Date.now();
        const failed = (goalId: string | null, kept: GoalDraft) => (error: unknown) =>
            afterSheetGone(closedAt, () => onSaveFailed?.({ goalId, name, draft: kept, error }));
        if (!goal) {
            // Same entry as last time (Try again): same tag, so it isn't added twice
            const as = JSON.stringify(form);
            const clientId = draft?.clientId && draft.taggedAs === as ? draft.clientId : newClientId();
            const kept: GoalDraft = { form, clientId, taggedAs: as };
            add.mutateAsync({ name, target, deadline: form.deadline, saved, icon: form.icon, clientId }).catch(failed(null, kept));
            tapSuccess();
            onClose();
            return;
        }
        if (!dirty) return onClose();
        const haveChanged = form.saved !== initial.saved;
        const rest = { ...form, saved: initial.saved };
        const othersChanged = JSON.stringify(rest) !== JSON.stringify(initial);
        edit
            .mutateAsync({
                id: goal._id,
                name,
                payload: othersChanged
                    ? { name, target, icon: form.icon, ...(form.deadline !== goal.deadline ? { deadline: form.deadline } : {}) }
                    : {},
                // "Have now" changed: it becomes the new starting point
                ...(haveChanged ? { saved } : {}),
                lowering: othersChanged && target < Number(goal.target),
            })
            .catch(failed(goal._id, { form }));
        tapSuccess();
        onClose();
    }

    function handleDelete() {
        if (!goal) return;
        const { _id: goalId, name } = goal;
        confirmSheet({
            title: `Delete ${name}?`,
            message: "The goal goes away. Your costs and income stay as they are.",
            confirmText: "Delete",
            onConfirm: () => {
                // Goes from the page at once; if the server says no, it comes back with a banner
                const closedAt = Date.now();
                del.mutateAsync(goalId).catch((error) => afterSheetGone(closedAt, () => onDeleteFailed?.({ goalId, name, error })));
                tapRemove();
                onClose();
            },
        });
    }

    return (
        <Modal visible={open} animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal={!dirty && !saving} onRequestClose={requestClose}>
            <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
                <View style={[styles.modal, { backgroundColor: T.page }]}>
                    <SheetHeader title={goal ? "Edit goal" : "New goal"} onClose={requestClose} onSave={handleSave} saving={saving} isDark={isDark} T={T} />

                    <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                        {!goal ? (
                            <Text style={[typography.subheadline, { color: T.muted, marginHorizontal: 16, marginBottom: 4 }]}>
                                What are you saving for, and by when? We'll show if your pay, bills and usual spending get you there.
                            </Text>
                        ) : null}

                        <SectionHeader title="GOAL" T={T} />
                        <NameAmountCard
                            name={form.name}
                            amount={form.amount}
                            onName={(v) => set("name", v)}
                            onAmount={(v) => set("amount", v)}
                            namePlaceholder="Like MacBook or Trip home"
                            amountLabel="Amount"
                            errors={shown}
                            disabled={saving}
                            T={T}
                        />
                        {goal?.state === "short" ? (
                            <Text style={[typography.footnote, local.footnote, { color: T.muted, marginTop: 2 }]}>
                                At this pace you'll have {moneyShort(Math.floor(goal.projected))} by {nearDate(goal.deadline)}.
                            </Text>
                        ) : null}

                        <SectionHeader title="BY WHEN" T={T} />
                        <View style={[styles.card, { backgroundColor: T.card }]}>
                            <DateRow
                                label="Needed by"
                                valueYmd={form.deadline}
                                onChangeYmd={(v) => set("deadline", v)}
                                minimumYmd={tomorrow}
                                maximumYmd={addDaysYmd(ymdToday(), 365 * 5)}
                                disabled={saving}
                                isDark={isDark}
                                T={T}
                            />
                        </View>

                        <SectionHeader title="WHAT YOU HAVE FOR IT NOW" T={T} />
                        <AmountRow label="Have now" value={form.saved} onChange={(v) => set("saved", v)} disabled={saving} T={T} />
                        <Text style={[typography.footnote, local.footnote, { color: T.muted, marginTop: 2 }]}>
                            {goal
                                ? "What the app thinks you've put aside for it. Change it if that's not right; it counts on from there."
                                : "Leave it empty if you're starting from nothing. From then on the app keeps track from your income, bills and costs."}
                        </Text>

                        <SectionHeader title="ICON" T={T} />
                        <View style={[styles.card, { backgroundColor: T.card }]}>
                            <View style={s.iconGrid}>
                                {GOAL_ICONS.map((i) => {
                                    const on = form.icon === i.key;
                                    return (
                                        <Pressable
                                            key={i.key}
                                            onPress={() => set("icon", i.key)}
                                            disabled={saving}
                                            style={[s.iconBtn, { backgroundColor: on ? T.accentSoft : T.chip, borderColor: on ? T.accent : "transparent" }]}
                                            accessibilityRole="button"
                                            accessibilityLabel={i.label}
                                            accessibilityState={{ selected: on }}
                                        >
                                            <Ionicons name={i.icon} size={20} color={on ? T.accent : T.muted} />
                                        </Pressable>
                                    );
                                })}
                            </View>
                        </View>

                        {goal ? (
                            <View style={[styles.card, { backgroundColor: T.card, marginTop: 12 }]}>
                                <Pressable onPress={handleDelete} disabled={saving} style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]} accessibilityRole="button">
                                    <Text style={[typography.body, { color: T.danger, flex: 1 }]}>Delete goal</Text>
                                </Pressable>
                            </View>
                        ) : null}

                        <ErrorCard message={error} title="Couldn't save" T={T} />
                    </ScrollView>
                </View>
            </KeyboardAvoidingView>
            <KeyboardDoneBar id={DONE_BAR} />
        </Modal>
    );
}

/** "Saved so far   $ 0.00" */
// Room for the cursor after the last digit
const amountSizer = { opacity: 0, paddingRight: 3 } as const;

export function AmountRow({ label, value, onChange, disabled, T, autoFocus }: { label: string; value: string; onChange: (v: string) => void; disabled: boolean; T: Tokens; autoFocus?: boolean }) {
    return (
        <View style={[styles.card, { backgroundColor: T.card }]}>
            <View style={styles.row}>
                <Text style={[styles.rowLabel, { color: T.text }]}>{label}</Text>
                {/* Takes the rest of the row, so "30000.00" isn't cut off */}
                <View style={[styles.amountWrap, { flex: 1, justifyContent: "flex-end" }]}>
                    <Text style={[typography.body, { color: value ? T.text : T.placeholder }]}>$</Text>
                    {/* An invisible copy of the text sets the width, so "$" sits right by the number and an amount
                        that's already filled in ("30000.00") isn't cut off when the sheet opens */}
                    <View style={{ flexShrink: 1 }}>
                        <Text style={[styles.amountInput, amountSizer]} numberOfLines={1} aria-hidden>
                            {value || "0.00"}
                        </Text>
                        <TextInput
                            value={value}
                            onChangeText={(v) => onChange(cleanAmount(v))}
                            placeholder="0.00"
                            placeholderTextColor={T.placeholder}
                            keyboardType="decimal-pad"
                            inputAccessoryViewID={DONE_BAR}
                            editable={!disabled}
                            autoFocus={autoFocus}
                            style={[styles.amountInput, StyleSheet.absoluteFill, { color: T.text, minWidth: 0 }]}
                        />
                    </View>
                </View>
            </View>
        </View>
    );
}

const s = StyleSheet.create({
    iconGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, padding: 14 },
    iconBtn: { width: 46, height: 46, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: 1.5 },
});
