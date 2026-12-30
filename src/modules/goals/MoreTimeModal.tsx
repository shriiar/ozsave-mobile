// src/modules/goals/MoreTimeModal.tsx
// "Give me more time": a new date for a goal whose date passed (or is about to). It keeps what it has and
// starts collecting money again from today.
import React, { useEffect, useState } from "react";
import { tapSuccess } from "@/src/lib/haptics";
import { Modal, ScrollView, Text, View } from "react-native";
import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { DateRow, SectionHeader, costFormStyles as styles, useTokens, ymdToday } from "../cost/AddCostModal";
import { ErrorCard, SheetHeader, incomeFormStyles as local } from "../income/AddIncomeModal";
import { useMoreTime, type Goal } from "./api";
import { moneyShort } from "./format";
import { addDaysYmd } from "./GoalModal";
import { useHeldWhileClosing } from "../../lib/useHeldWhileClosing";
import { afterSheetGone } from "../../lib/optimisticSave";

type Props = {
    goal: Goal | null;
    onClose: () => void;
    /** Try again after a failed save: the date picked then */
    draftDeadline?: string | null;
    /** The save failed after the sheet closed (it closes at once; the goal has gone back) */
    onSaveFailed?: (failure: { goalId: string; name: string; deadline: string; error: unknown }) => void;
};

export default function MoreTimeModal({ goal: goalProp, onClose, draftDeadline, onSaveFailed }: Props) {
    // Keep the goal while the sheet slides away, so it closes like the others instead of vanishing
    const open = !!goalProp;
    const goal = useHeldWhileClosing(open, goalProp);
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const moreTime = useMoreTime();
    const tomorrow = addDaysYmd(ymdToday(), 1);

    // A month from today to start with: easy to change
    const [deadline, setDeadline] = useState(addDaysYmd(ymdToday(), 30));
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!open || !goal) return;
        setDeadline(draftDeadline ?? addDaysYmd(ymdToday(), 30));
        setError(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, goal?._id]);

    if (!goal) return null;

    function handleSave() {
        if (!goal) return;
        setError(null);
        // Closes now: the new date shows on the page straight away and saves behind it
        const { _id: goalId, name } = goal;
        const closedAt = Date.now();
        moreTime.mutateAsync({ id: goalId, deadline }).catch((error) => afterSheetGone(closedAt, () => onSaveFailed?.({ goalId, name, deadline, error })));
        tapSuccess();
        onClose();
    }

    return (
        <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
            <View style={[styles.modal, { backgroundColor: T.page }]}>
                <SheetHeader title="More time" onClose={onClose} onSave={handleSave} saving={false} isDark={isDark} T={T} />
                <ScrollView contentContainerStyle={styles.body}>
                    <Text style={[typography.subheadline, { color: T.muted, marginHorizontal: 16, marginBottom: 4 }]}>
                        {goal.name}: you have {moneyShort(goal.saved)} of {moneyShort(goal.target)}. Pick a new date and it keeps
                        going from there.
                    </Text>

                    <SectionHeader title="NEW DATE" T={T} />
                    <View style={[styles.card, { backgroundColor: T.card }]}>
                        <DateRow
                            label="Needed by"
                            valueYmd={deadline}
                            onChangeYmd={setDeadline}
                            minimumYmd={tomorrow}
                            maximumYmd={addDaysYmd(ymdToday(), 365 * 5)}
                            disabled={false}
                            isDark={isDark}
                            T={T}
                        />
                    </View>
                    <Text style={[typography.footnote, local.footnote, { color: T.muted, marginTop: 2 }]}>
                        It keeps the {moneyShort(goal.saved)} it has. Money you have left over after today goes towards it again.
                    </Text>

                    <ErrorCard message={error} title="Couldn't save" T={T} />
                </ScrollView>
            </View>
        </Modal>
    );
}
