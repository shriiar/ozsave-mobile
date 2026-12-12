// src/modules/income/IncomeFilterModal.tsx
//
// Income filters in the same grouped style as the cost filter (built from the same pieces):
//   SEARCH name · SHOW: Received / Expected, type chips, date range · SORT segments
import React from "react";
import { Modal, Pressable, ScrollView, Text, TextInput, View, StyleSheet } from "react-native";
import { GlassView } from "expo-glass-effect";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/src/context/ThemeContext";
import { useGlassStyle } from "@/src/context/GlassStyleContext";
import { DateRangePicker } from "@/src/components/DateRangePicker";
import { typography } from "@/src/theme/typography";
import { Expandable, SectionHeader, Separator, costFormStyles, useTokens } from "../cost/AddCostModal";
import { TypeChips, incomeFormStyles } from "./AddIncomeModal";
import type { IncomeSource, IncomeType } from "./api";

export type SortBy = "date" | "amount" | "name";
export type SortOrder = 1 | -1;

export type IncomeFiltersDraft = {
    name: string;
    source: IncomeSource | "all";
    incomeType: IncomeType | "all";
    from: string; // YYYY-MM-DD
    to: string; // YYYY-MM-DD
    sortBy: SortBy;
    sortOrder: SortOrder;
};

type Props = {
    open: boolean;
    draft: IncomeFiltersDraft;
    setDraft: (next: IncomeFiltersDraft) => void;
    onApply: () => void;
    onClear: () => void;
    onClose: () => void;
};

// "Received" is what the API calls manual; "Expected" is estimate
const KIND_OPTIONS: { key: IncomeSource | "all"; label: string }[] = [
    { key: "all", label: "All" },
    { key: "manual", label: "Received" },
    { key: "estimate", label: "Expected" },
];

const SORT_OPTIONS: { key: SortBy; label: string }[] = [
    { key: "date", label: "Date" },
    { key: "amount", label: "Amount" },
    { key: "name", label: "Name" },
];

/** What "descending" and "ascending" mean for each sort, in plain words. */
const ORDER_LABELS: Record<SortBy, { desc: string; asc: string }> = {
    date: { desc: "Newest first", asc: "Oldest first" },
    amount: { desc: "Highest first", asc: "Lowest first" },
    name: { desc: "Z to A", asc: "A to Z" },
};

function shortDate(ymd: string) {
    const [y, m, d] = ymd.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function rangeLabel(from: string, to: string) {
    if (!from) return "Any time";
    if (!to || to === from) return shortDate(from);
    return `${shortDate(from)} – ${shortDate(to)}`;
}

export default function IncomeFilterModal({ open, draft, setDraft, onApply, onClear, onClose }: Props) {
    const { resolvedTheme } = useTheme();
    const { glassStyle } = useGlassStyle();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);

    const [calendarOpen, setCalendarOpen] = React.useState(false);

    // Each opening starts with the calendar folded away
    React.useEffect(() => {
        if (open) setCalendarOpen(false);
    }, [open]);

    const anythingSet =
        !!draft.name.trim() ||
        draft.source !== "all" ||
        draft.incomeType !== "all" ||
        !!draft.from ||
        draft.sortBy !== "date" ||
        draft.sortOrder !== -1;

    const set = (patch: Partial<IncomeFiltersDraft>) => setDraft({ ...draft, ...patch });

    return (
        <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
            <View style={[costFormStyles.modal, { backgroundColor: T.page }]}>
                {/* Header */}
                <View style={costFormStyles.header}>
                    <Pressable onPress={onClose} hitSlop={10}>
                        <GlassView glassEffectStyle={glassStyle} isInteractive colorScheme={isDark ? "dark" : "light"} style={costFormStyles.closeBtn}>
                            <Ionicons name="close" size={18} color={T.text} />
                        </GlassView>
                    </Pressable>

                    <Text style={[typography.headline, { color: T.text }]}>Filters</Text>

                    <Pressable onPress={onApply} style={({ pressed }) => [{ opacity: pressed ? 0.9 : 1 }]}>
                        <GlassView
                            glassEffectStyle={glassStyle}
                            isInteractive
                            tintColor={T.accent}
                            colorScheme={isDark ? "dark" : "light"}
                            style={costFormStyles.saveBtn}
                        >
                            <Text style={[typography.subheadlineEmphasized, { color: "#fff" }]}>Apply</Text>
                        </GlassView>
                    </Pressable>
                </View>

                <ScrollView style={{ flex: 1 }} contentContainerStyle={costFormStyles.body} keyboardShouldPersistTaps="handled">
                    {/* Name search */}
                    <SectionHeader title="SEARCH" T={T} />
                    <View style={[costFormStyles.card, { backgroundColor: T.card }]}>
                        <View style={styles.searchRow}>
                            <Ionicons name="search" size={17} color={T.placeholder} />
                            <TextInput
                                value={draft.name}
                                onChangeText={(t) => set({ name: t })}
                                placeholder="Income name"
                                placeholderTextColor={T.placeholder}
                                autoCapitalize="none"
                                autoCorrect={false}
                                returnKeyType="search"
                                onSubmitEditing={onApply}
                                style={[typography.body, styles.searchInput, { color: T.text }]}
                            />
                            {draft.name ? (
                                <Pressable onPress={() => set({ name: "" })} hitSlop={10} accessibilityLabel="Clear search">
                                    <Ionicons name="close-circle" size={18} color={T.placeholder} />
                                </Pressable>
                            ) : null}
                        </View>
                    </View>

                    {/* Received or expected, type, date */}
                    <SectionHeader title="SHOW" T={T} />
                    <View style={[costFormStyles.card, { backgroundColor: T.card }]}>
                        <View style={styles.segmentRow}>
                            <View style={[styles.segment, { backgroundColor: T.chip }]}>
                                {KIND_OPTIONS.map((o) => {
                                    const active = draft.source === o.key;
                                    return (
                                        <Pressable
                                            key={o.key}
                                            onPress={() => set({ source: o.key })}
                                            style={[styles.segmentItem, active ? { backgroundColor: T.accentSoft } : null]}
                                        >
                                            <Text style={[typography.footnoteEmphasized, { color: active ? T.accent : T.text }]}>{o.label}</Text>
                                        </Pressable>
                                    );
                                })}
                            </View>
                        </View>
                        <Separator T={T} />
                        <View style={incomeFormStyles.typeBlock}>
                            <Text style={[costFormStyles.rowLabel, { color: T.text }]}>Type</Text>
                            <TypeChips<IncomeType | "all">
                                value={draft.incomeType}
                                onChange={(t) => set({ incomeType: t })}
                                disabled={false}
                                isDark={isDark}
                                T={T}
                                allLabel="Any"
                            />
                        </View>
                        <Separator T={T} />
                        <Pressable
                            onPress={() => setCalendarOpen((v) => !v)}
                            style={({ pressed }) => [costFormStyles.row, { opacity: pressed ? 0.6 : 1 }]}
                        >
                            <Text style={[costFormStyles.rowLabel, { color: T.text }]}>Date</Text>
                            <View style={costFormStyles.rowValue}>
                                <Text style={[typography.body, { color: draft.from ? T.accent : T.muted }]}>{rangeLabel(draft.from, draft.to)}</Text>
                                <Ionicons name={calendarOpen ? "chevron-up" : "chevron-down"} size={16} color={T.placeholder} />
                            </View>
                        </Pressable>
                        <Expandable open={calendarOpen}>
                            <Separator T={T} />
                            <View style={styles.calendarWrap}>
                                <Text style={[typography.footnote, { color: T.muted, marginBottom: 6 }]}>Tap a start day, then an end day.</Text>
                                <DateRangePicker
                                    from={draft.from}
                                    to={draft.to}
                                    onChange={(next) => set(next)}
                                    isDark={isDark}
                                    text={T.text}
                                    muted={T.muted}
                                    tile={T.card}
                                    ring={T.separator}
                                    primary={T.accent}
                                />
                                {draft.from ? (
                                    <Pressable onPress={() => set({ from: "", to: "" })} hitSlop={8} style={styles.clearDates}>
                                        <Text style={[typography.footnoteEmphasized, { color: T.accent }]}>Any time</Text>
                                    </Pressable>
                                ) : null}
                            </View>
                        </Expandable>
                    </View>

                    {/* Sort */}
                    <SectionHeader title="SORT BY" T={T} />
                    <View style={[costFormStyles.card, { backgroundColor: T.card }]}>
                        <View style={styles.segmentRow}>
                            <View style={[styles.segment, { backgroundColor: T.chip }]}>
                                {SORT_OPTIONS.map((o) => {
                                    const active = draft.sortBy === o.key;
                                    return (
                                        <Pressable
                                            key={o.key}
                                            onPress={() => set({ sortBy: o.key })}
                                            style={[styles.segmentItem, active ? { backgroundColor: T.accentSoft } : null]}
                                        >
                                            <Text style={[typography.footnoteEmphasized, { color: active ? T.accent : T.text }]}>{o.label}</Text>
                                        </Pressable>
                                    );
                                })}
                            </View>
                        </View>
                        <Separator T={T} />
                        {([-1, 1] as SortOrder[]).map((order, i) => {
                            const active = draft.sortOrder === order;
                            const label = order === -1 ? ORDER_LABELS[draft.sortBy].desc : ORDER_LABELS[draft.sortBy].asc;
                            return (
                                <View key={order}>
                                    {i > 0 ? <Separator T={T} /> : null}
                                    <Pressable
                                        onPress={() => set({ sortOrder: order })}
                                        style={({ pressed }) => [costFormStyles.row, { opacity: pressed ? 0.6 : 1 }]}
                                    >
                                        <Text style={[costFormStyles.rowLabel, { color: T.text }]}>{label}</Text>
                                        {active ? <Ionicons name="checkmark" size={18} color={T.accent} /> : null}
                                    </Pressable>
                                </View>
                            );
                        })}
                    </View>

                    {anythingSet ? (
                        <Pressable onPress={onClear} style={({ pressed }) => [costFormStyles.addItem, { opacity: pressed ? 0.6 : 1 }]}>
                            <Text style={[typography.bodyEmphasized, { color: T.danger }]}>Clear all filters</Text>
                        </Pressable>
                    ) : null}
                </ScrollView>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    searchRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, minHeight: 48 },
    searchInput: { flex: 1, paddingVertical: 12 },
    calendarWrap: { paddingHorizontal: 12, paddingTop: 10, paddingBottom: 12 },
    clearDates: { alignSelf: "center", paddingTop: 8 },
    segmentRow: { paddingHorizontal: 12, paddingVertical: 10 },
    segment: { flexDirection: "row", borderRadius: 10, padding: 3 },
    segmentItem: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 7, borderRadius: 8 },
});
