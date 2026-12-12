// src/modules/cost/CostFilterModal.tsx
//
// Cost filters in the same iOS "grouped" style as Add / Edit cost (built from the same pieces):
//   PAID BY chips · CATEGORY row (opens a list) · DATE row (opens a calendar) · SORT segments
import React, { useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View, StyleSheet } from "react-native";
import { GlassView } from "expo-glass-effect";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/src/context/ThemeContext";
import { useGlassStyle } from "@/src/context/GlassStyleContext";
import { useAuth } from "@/src/context/AuthContext";
import { DateRangePicker } from "@/src/components/DateRangePicker";
import { typography } from "@/src/theme/typography";
import { ChipSlider, Expandable, MemberChip, SectionHeader, Separator, costFormStyles, useTokens } from "./AddCostModal";

export type SortBy = "date" | "amount" | "name";
export type SortOrder = 1 | -1;

export type CostFiltersDraft = {
    paidBy: string; // "all" or memberId
    /** Kept for the query API; the filter no longer sets it ("You" under Paid by does the same job). */
    onlyMine: boolean;
    category: string; // "all" or a CostCategory value
    from: string; // YYYY-MM-DD
    to: string; // YYYY-MM-DD
    sortBy: SortBy;
    sortOrder: SortOrder;
};

// Same list and icons as the Add / Edit cost category picker.
const CATEGORY_OPTIONS = [
    { key: "groceries", label: "Groceries", icon: "cart-outline" },
    { key: "rent", label: "Rent", icon: "home-outline" },
    { key: "utilities", label: "Utilities", icon: "flash-outline" },
    { key: "transport", label: "Public Transport", icon: "bus-outline" },
    { key: "private_transport", label: "Private Transport", icon: "car-outline" },
    { key: "eating_out", label: "Eating out", icon: "restaurant-outline" },
    { key: "shopping", label: "Shopping", icon: "bag-outline" },
    { key: "health", label: "Health", icon: "medkit-outline" },
    { key: "entertainment", label: "Entertainment", icon: "film-outline" },
    { key: "education", label: "Education", icon: "school-outline" },
    { key: "subscriptions", label: "Subscriptions", icon: "repeat-outline" },
    { key: "personal_care", label: "Personal Care", icon: "sparkles-outline" },
    { key: "insurance", label: "Insurance", icon: "shield-checkmark-outline" },
    { key: "travel", label: "Travel/Holidays", icon: "airplane-outline" },
    { key: "other", label: "Other", icon: "ellipsis-horizontal-circle-outline" },
] as const;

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

type HouseMember = { _id: string; name: string; email: string };

type Props = {
    open: boolean;
    members: HouseMember[];
    draft: CostFiltersDraft;
    setDraft: (next: CostFiltersDraft) => void;
    onApply: () => void;
    onClear: () => void;
    onClose: () => void;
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

export default function CostFilterModal({ open, members, draft, setDraft, onApply, onClear, onClose }: Props) {
    const { resolvedTheme } = useTheme();
    const { glassStyle } = useGlassStyle();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const { user } = useAuth();
    const currentUserId = (user as any)?._id as string | undefined;

    const [categoryOpen, setCategoryOpen] = useState(false);
    const [calendarOpen, setCalendarOpen] = useState(false);

    // Each opening starts with the calendar folded away
    React.useEffect(() => {
        if (open) setCalendarOpen(false);
    }, [open]);

    // You first (as "You"), then everyone else; duplicates removed
    const people = useMemo(() => {
        const map = new Map<string, HouseMember>();
        for (const m of members || []) map.set(m._id, m);
        const all = Array.from(map.values());
        const me = all.find((m) => m._id === currentUserId);
        const others = all.filter((m) => m._id !== currentUserId);
        return me ? [{ ...me, name: "You" }, ...others] : others;
    }, [members, currentUserId]);

    const category = CATEGORY_OPTIONS.find((c) => c.key === draft.category);
    const anythingSet =
        draft.paidBy !== "all" || draft.onlyMine || draft.category !== "all" || !!draft.from || draft.sortBy !== "date" || draft.sortOrder !== -1;

    const set = (patch: Partial<CostFiltersDraft>) => setDraft({ ...draft, ...patch });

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

                <ScrollView style={{ flex: 1 }} contentContainerStyle={costFormStyles.body}>
                    {/* Paid by (only when there's someone besides you to pick) */}
                    {people.length > 1 ? (
                        <>
                            <SectionHeader title="PAID BY" T={T} />
                            <View style={[costFormStyles.card, { backgroundColor: T.card }]}>
                                <View style={costFormStyles.sharedRow}>
                                    <ChipSlider T={T}>
                                        <Pressable
                                            onPress={() => set({ paidBy: "all", onlyMine: false })}
                                            style={({ pressed }) => [
                                                costFormStyles.memberChip,
                                                styles.anyoneChip,
                                                {
                                                    backgroundColor: draft.paidBy === "all" && !draft.onlyMine ? T.accentSoft : T.chip,
                                                    opacity: pressed ? 0.75 : 1,
                                                },
                                            ]}
                                        >
                                            <Text
                                                style={[
                                                    typography.footnoteEmphasized,
                                                    { color: draft.paidBy === "all" && !draft.onlyMine ? T.accent : T.text },
                                                ]}
                                            >
                                                Anyone
                                            </Text>
                                        </Pressable>
                                        {people.map((m) => {
                                            // An old "Only mine" filter means the same as "You"
                                            const selected = draft.paidBy === m._id || (draft.onlyMine && m._id === currentUserId);
                                            return (
                                                <MemberChip
                                                    key={m._id}
                                                    member={m}
                                                    selected={selected}
                                                    onPress={() => set({ paidBy: m._id, onlyMine: false })}
                                                    disabled={false}
                                                    T={T}
                                                />
                                            );
                                        })}
                                    </ChipSlider>
                                </View>
                            </View>
                        </>
                    ) : null}

                    {/* Category + date */}
                    <SectionHeader title="SHOW" T={T} />
                    <View style={[costFormStyles.card, { backgroundColor: T.card }]}>
                        <Pressable
                            onPress={() => setCategoryOpen(true)}
                            style={({ pressed }) => [costFormStyles.row, { opacity: pressed ? 0.6 : 1 }]}
                        >
                            <Text style={[costFormStyles.rowLabel, { color: T.text }]}>Category</Text>
                            <View style={costFormStyles.rowValue}>
                                {category ? <Ionicons name={category.icon as any} size={16} color={T.muted} /> : null}
                                <Text style={[typography.body, { color: T.muted }]}>{category?.label ?? "All"}</Text>
                                <Ionicons name="chevron-forward" size={16} color={T.placeholder} />
                            </View>
                        </Pressable>
                        <Separator T={T} />
                        <Pressable
                            onPress={() => setCalendarOpen((v) => !v)}
                            style={({ pressed }) => [costFormStyles.row, { opacity: pressed ? 0.6 : 1 }]}
                        >
                            <Text style={[costFormStyles.rowLabel, { color: T.text }]}>Date</Text>
                            <View style={costFormStyles.rowValue}>
                                <Text style={[typography.body, { color: draft.from ? T.accent : T.muted }]}>
                                    {rangeLabel(draft.from, draft.to)}
                                </Text>
                                <Ionicons name={calendarOpen ? "chevron-up" : "chevron-down"} size={16} color={T.placeholder} />
                            </View>
                        </Pressable>
                        <Expandable open={calendarOpen}>
                            <Separator T={T} />
                            <View style={styles.calendarWrap}>
                                <Text style={[typography.footnote, { color: T.muted, marginBottom: 6 }]}>
                                    Tap a start day, then an end day.
                                </Text>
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

            {/* Category list */}
            <Modal transparent visible={categoryOpen} animationType="fade" onRequestClose={() => setCategoryOpen(false)}>
                <Pressable style={costFormStyles.sheetBackdrop} onPress={() => setCategoryOpen(false)}>
                    <Pressable style={[costFormStyles.sheet, { backgroundColor: T.card, paddingVertical: 6 }]} onPress={() => {}}>
                        <Text style={[typography.footnoteEmphasized, { color: T.muted, paddingHorizontal: 16, paddingVertical: 10 }]}>
                            CATEGORY
                        </Text>
                        <ScrollView style={{ maxHeight: 460 }}>
                            {[{ key: "all", label: "All categories", icon: "apps-outline" }, ...CATEGORY_OPTIONS].map((c, i) => {
                                const active = c.key === draft.category;
                                return (
                                    <View key={c.key}>
                                        {i > 0 ? <Separator T={T} inset={48} /> : null}
                                        <Pressable
                                            onPress={() => {
                                                set({ category: c.key });
                                                setCategoryOpen(false);
                                            }}
                                            style={({ pressed }) => [costFormStyles.listRow, { opacity: pressed ? 0.6 : 1 }]}
                                        >
                                            <Ionicons name={c.icon as any} size={18} color={active ? T.accent : T.muted} />
                                            <Text style={[typography.body, { color: T.text, flex: 1 }]}>{c.label}</Text>
                                            {active ? <Ionicons name="checkmark" size={18} color={T.accent} /> : null}
                                        </Pressable>
                                    </View>
                                );
                            })}
                        </ScrollView>
                    </Pressable>
                </Pressable>
            </Modal>
        </Modal>
    );
}

const styles = StyleSheet.create({
    anyoneChip: { paddingLeft: 12, height: 34, justifyContent: "center" },
    calendarWrap: { paddingHorizontal: 12, paddingTop: 10, paddingBottom: 12 },
    clearDates: { alignSelf: "center", paddingTop: 8 },
    segmentRow: { paddingHorizontal: 12, paddingVertical: 10 },
    segment: { flexDirection: "row", borderRadius: 10, padding: 3 },
    segmentItem: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 7, borderRadius: 8 },
});
