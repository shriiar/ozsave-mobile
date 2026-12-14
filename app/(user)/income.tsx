// app/income.tsx
import { GlassView } from "expo-glass-effect";
import React, { useEffect, useMemo, useRef, useState } from "react";
import Toast from "react-native-toast-message";
import { loadErrorDetail } from "../../src/lib/loadError";
import {
    ActivityIndicator,
    Animated,
    FlatList,
    Pressable,
    RefreshControl,
    StyleSheet,
    Text,
    View,
} from "react-native";

import { Ionicons } from "@expo/vector-icons";
import { Swipeable } from "react-native-gesture-handler";
import { useIsFocused } from "@react-navigation/native";
import { useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// Old pill nav bar shell — replaced by the native tab bar at app/(user)/_layout.tsx.
// Kept for reference/rollback, not currently used.
// import DashboardShell from "@/src/modules/shell/DashboardShell";
import { useScrollToTop } from "@/src/hooks/useScrollToTop";
import { useRemountOnThemeRefocus } from "@/src/hooks/useRemountOnThemeRefocus";
import { useTheme } from "@/src/context/ThemeContext";
import { useAuth } from "@/src/context/AuthContext";
import { typography } from "@/src/theme/typography";
import { accentColor } from "@/src/theme/accent";

import type { IncomeRow, IncomeSource, IncomeType } from "@/src/modules/income/api";
import { useInfiniteIncomes, useUpdateIncome } from "@/src/modules/income/hooks/useIncomeApi";
import Reanimated, { Easing as REasing, FadeIn } from "react-native-reanimated";

import IncomeFilterModal, { IncomeFiltersDraft } from "@/src/modules/income/IncomeFilterModal";
import AddIncomeModal from "@/src/modules/income/AddIncomeModal";
import EditIncomeModal from "@/src/modules/income/EditIncomeModal";
import { useQueryClient } from "@tanstack/react-query";
import { RemovableRow } from "@/src/components/RemovableRow";
import { neighbours, removeFromInfinite } from "@/src/lib/removeFromInfinite";
import DeleteIncomeModal from "@/src/modules/income/DeleteIncomeModal";

const PAGE_SIZE = 10;

function money(n: number) {
    if (!Number.isFinite(n)) return "$0.00";
    return `$${n.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const TYPE_STYLE: Record<IncomeType, { label: string; light: string; dark: string }> = {
    tfn: { label: "TFN", light: "#D63384", dark: "#F0559E" },
    abn: { label: "ABN", light: "#7C3AED", dark: "#9D6BFF" },
    cash: { label: "Cash", light: "#30B0C7", dark: "#40C8E0" },
};

/** Local calendar day, for grouping rows under day headings. */
function dayKey(iso: string) {
    const d = new Date(iso);
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}
/** "Today", "Yesterday", "Tue 9 Dec" (plus the year if it isn't this year). */
function dayLabel(iso: string) {
    const d = new Date(iso);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (dayKey(iso) === dayKey(today.toISOString())) return "Today";
    if (dayKey(iso) === dayKey(yesterday.toISOString())) return "Yesterday";
    return d.toLocaleDateString("en-AU", {
        weekday: "short",
        day: "numeric",
        month: "short",
        ...(d.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}),
    });
}
function shortDate(iso: string) {
    return new Date(iso).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" });
}
function endOfToday() {
    const d = new Date();
    d.setHours(23, 59, 59, 999);
    return d.getTime();
}
/** Expected income dated after today goes in one "Upcoming" group instead of under future days. */
function isUpcoming(item: IncomeRow) {
    return item.source === "estimate" && new Date(item.date).getTime() > endOfToday();
}
/** Which heading group a row belongs to when the list is sorted by date. */
function groupKey(item: IncomeRow) {
    return isUpcoming(item) ? "upcoming" : dayKey(item.date);
}

/**
 * Shown when the list is empty, in the same drawn style as the cost list.
 * Two versions: no income at all (Add income) or a filter hiding everything (Clear filters).
 */
function IncomeEmptyState({
    isDark,
    filtered,
    onAdd,
    onClearFilters,
}: {
    isDark: boolean;
    filtered: boolean;
    onAdd: () => void;
    onClearFilters: () => void;
}) {
    const accent = accentColor(isDark);
    const card = isDark ? "#1C1C1E" : "#FFFFFF";
    const bar = isDark ? "rgba(255,255,255,0.10)" : "rgba(60,60,67,0.10)";
    const barSoft = isDark ? "rgba(255,255,255,0.06)" : "rgba(60,60,67,0.06)";
    const text = isDark ? "#FFFFFF" : "#000000";
    const muted = isDark ? "rgba(235,235,245,0.6)" : "rgba(60,60,67,0.6)";
    // Placeholder rows tinted with the TFN, ABN and Cash colours
    const ghostRows = [
        { tint: "#D63384", name: 104, sub: 64, amt: 44 },
        { tint: "#7C3AED", name: 80, sub: 88, amt: 36 },
        { tint: "#30B0C7", name: 120, sub: 52, amt: 48 },
    ];

    return (
        <Reanimated.View entering={FadeIn.duration(320).easing(REasing.inOut(REasing.ease))} style={styles.emptyWrap}>
            <View style={styles.emptyArt}>
                <View style={[styles.ghostCard, { backgroundColor: card }]}>
                    {ghostRows.map((r, i) => (
                        <View key={i} style={[styles.ghostRow, { opacity: 1 - i * 0.28 }]}>
                            {i > 0 ? <View style={[styles.ghostSeparator, { backgroundColor: barSoft }]} /> : null}
                            <View style={[styles.ghostIcon, { backgroundColor: r.tint + (isDark ? "33" : "22") }]} />
                            <View style={{ flex: 1, gap: 6 }}>
                                <View style={[styles.ghostBar, { width: r.name, backgroundColor: bar }]} />
                                <View style={[styles.ghostBar, { width: r.sub, height: 6, backgroundColor: barSoft }]} />
                            </View>
                            <View style={[styles.ghostBar, { width: r.amt, backgroundColor: bar }]} />
                        </View>
                    ))}
                </View>
                <View style={[styles.emptyBadge, { backgroundColor: accent, borderColor: isDark ? "#000000" : "#F2F2F7" }]}>
                    <Ionicons name={filtered ? "funnel-outline" : "wallet-outline"} size={26} color="#FFFFFF" />
                </View>
            </View>

            <Text style={[typography.title3, { color: text, fontWeight: "600", textAlign: "center" }]}>
                {filtered ? "No matching income" : "No income yet"}
            </Text>
            <Text style={[typography.subheadline, { color: muted, textAlign: "center", marginTop: 6, maxWidth: 280 }]}>
                {filtered
                    ? "Nothing fits these filters. Try a wider date range or another type."
                    : "Pay you've received or expect will show up here."}
            </Text>

            <Pressable
                onPress={filtered ? onClearFilters : onAdd}
                style={({ pressed }) => [styles.emptyBtn, { backgroundColor: accent + (isDark ? "33" : "22"), opacity: pressed ? 0.7 : 1 }]}
            >
                <Ionicons name={filtered ? "close-circle" : "add-circle"} size={18} color={accent} />
                <Text style={[typography.subheadlineEmphasized, { color: accent }]}>{filtered ? "Clear filters" : "Add income"}</Text>
            </Pressable>
        </Reanimated.View>
    );
}

function IncomeCard({
    item,
    isDark,
    heading,
    isFirst,
    isLast,
    showDate,
    onPress,
    onDelete,
    onMarkReceived,
    onSwipeStart,
    onSwipeOpen,
    onSwipeClose,
}: {
    item: IncomeRow;
    isDark: boolean;
    /** Day (or "Upcoming") heading to show above this row, or null. */
    heading: string | null;
    /** First / last row of its group: gets the rounded top / bottom corners. */
    isFirst: boolean;
    isLast: boolean;
    /** Put the date in the second line (no day headings, or inside "Upcoming"). */
    showDate: boolean;
    onPress: (id: string) => void;
    onDelete: (id: string, name: string) => void;
    onMarkReceived: (item: IncomeRow) => void;
    onSwipeStart: (id: string) => void;
    onSwipeOpen: (id: string, closeFn: () => void) => void;
    onSwipeClose: (id: string) => void;
}) {
    const swipeRef = useRef<Swipeable>(null);
    const closeSelf = () => swipeRef.current?.close();
    // Pressable only cancels its own tap when the touch leaves its bounds —
    // a straight horizontal swipe never does, so it fires onPress even
    // while Swipeable is also reacting to the same drag. This flag, driven
    // by Swipeable's own native gesture callback, is the reliable signal.
    const isSwipingRef = useRef(false);

    const T = useMemo(
        () => ({
            row: isDark ? "#1C1C1E" : "#FFFFFF",
            separator: isDark ? "rgba(84,84,88,0.6)" : "rgba(60,60,67,0.18)",
            text: isDark ? "#FFFFFF" : "#000000",
            muted: isDark ? "rgba(235,235,245,0.6)" : "rgba(60,60,67,0.6)",
        }),
        [isDark]
    );

    const expected = item.source === "estimate";
    const type = item.incomeType ? TYPE_STYLE[item.incomeType] : null;
    const typeColor = type ? (isDark ? type.dark : type.light) : isDark ? "#8E8E93" : "#8E8E93";
    const kind = expected ? "Expected" : item.source === "import" ? "Imported" : "Received";
    const second = [kind, showDate ? shortDate(item.date) : "", item.tags?.length ? item.tags.join(", ") : ""].filter(Boolean).join(" · ");

    function renderRightActions(progress: Animated.AnimatedInterpolation<number>, _dragX: Animated.AnimatedInterpolation<number>) {
        // Only transform (scale/translateX) — never opacity here. Opacity on
        // a GlassView ancestor permanently breaks its native rendering on
        // iOS 26.1+ (falls back to flat/colorless).
        const scale = progress.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 1.15, 1], extrapolate: "clamp" });
        const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [18, 0], extrapolate: "clamp" });

        return (
            <View style={[styles.swipeActionsWrap, expected ? { width: 128 } : null]}>
                {expected ? (
                    <Animated.View style={[styles.deleteAction, { transform: [{ translateX }, { scale }] }]}>
                        <Pressable
                            onPress={() => {
                                closeSelf();
                                onMarkReceived(item);
                            }}
                            style={({ pressed }) => [{ opacity: pressed ? 0.86 : 1 }]}
                            hitSlop={6}
                            accessibilityLabel={`Mark ${item.name} as received`}
                        >
                            <GlassView
                                isInteractive
                                tintColor="rgba(52,199,89,0.95)"
                                colorScheme={isDark ? "dark" : "light"}
                                style={styles.deleteBtn}
                            >
                                <Ionicons name="checkmark" size={20} color="#fff" />
                            </GlassView>
                        </Pressable>
                    </Animated.View>
                ) : null}
                <Animated.View style={[styles.deleteAction, { transform: [{ translateX }, { scale }] }]}>
                    <Pressable
                        onPress={() => {
                            // Deliberately not closing the swipe here — keeping the
                            // row open makes it clear which item is being deleted
                            // while the confirmation is up.
                            onDelete(item._id, item.name);
                        }}
                        style={({ pressed }) => [{ opacity: pressed ? 0.86 : 1 }]}
                        hitSlop={6}
                        accessibilityLabel={`Delete ${item.name}`}
                    >
                        <GlassView
                            isInteractive
                            tintColor="rgba(239,68,68,0.95)"
                            colorScheme={isDark ? "dark" : "light"}
                            style={styles.deleteBtn}
                        >
                            <Ionicons name="trash-outline" size={18} color="#fff" />
                        </GlassView>
                    </Pressable>
                </Animated.View>
            </View>
        );
    }

    return (
        <View style={isLast ? styles.groupGap : null}>
            {heading ? <Text style={[styles.dayHeading, { color: T.muted }]}>{heading}</Text> : null}
            <Swipeable
                ref={swipeRef}
                renderRightActions={renderRightActions}
                rightThreshold={28}
                overshootRight={false}
                friction={1.8}
                activeOffsetX={[-8, 8]}
                failOffsetY={[-20, 20]}
                dragOffsetFromRightEdge={24}
                onSwipeableOpenStartDrag={() => {
                    isSwipingRef.current = true;
                    onSwipeStart(item._id);
                }}
                onSwipeableOpen={() => {
                    isSwipingRef.current = false;
                    onSwipeOpen(item._id, closeSelf);
                }}
                onSwipeableClose={() => {
                    isSwipingRef.current = false;
                    onSwipeClose(item._id);
                }}
            >
                <Pressable
                    onPress={() => {
                        if (isSwipingRef.current) return;
                        swipeRef.current?.close();
                        onPress(item._id);
                    }}
                    style={({ pressed }) => [
                        styles.incomeRow,
                        {
                            backgroundColor: pressed ? (isDark ? "#2C2C2E" : "#E5E5EA") : T.row,
                            borderTopLeftRadius: isFirst ? 14 : 0,
                            borderTopRightRadius: isFirst ? 14 : 0,
                            borderBottomLeftRadius: isLast ? 14 : 0,
                            borderBottomRightRadius: isLast ? 14 : 0,
                        },
                    ]}
                >
                    {/* hairline between rows of the same group, inset past the icon like iOS lists */}
                    {!isFirst ? <View style={[styles.rowSeparator, { backgroundColor: T.separator }]} /> : null}

                    <View style={[styles.typeIcon, { backgroundColor: typeColor }]}>
                        {item.incomeType === "cash" ? (
                            <Ionicons name="cash-outline" size={18} color="#FFFFFF" />
                        ) : type ? (
                            <Text style={styles.typeIconText}>{type.label}</Text>
                        ) : (
                            <Ionicons name="help" size={16} color="#FFFFFF" />
                        )}
                    </View>

                    <View style={styles.mid}>
                        <Text style={[styles.incomeName, { color: T.text }]} numberOfLines={1}>
                            {item.name}
                        </Text>
                        <View style={styles.secondRow}>
                            {expected ? <Ionicons name="time-outline" size={12} color={T.muted} /> : null}
                            <Text style={[styles.incomeSub, { color: T.muted }]} numberOfLines={1}>
                                {second}
                            </Text>
                        </View>
                    </View>

                    <View style={styles.right}>
                        <Text style={[styles.incomeAmount, { color: expected ? T.muted : T.text }]}>{money(item.amount)}</Text>
                        {expected ? <Text style={[styles.incomeLine, { color: T.muted }]}>expected</Text> : null}
                    </View>
                </Pressable>
            </Swipeable>
        </View>
    );
}

export default function IncomeScreen() {
    const listRef = useScrollToTop<FlatList>("/income");
    const remountKey = useRemountOnThemeRefocus();
    const isFocused = useIsFocused();

    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const { refreshing, refreshUser } = useAuth();

    const insets = useSafeAreaInsets();
    const TOPBAR_H = 52;
    const bottomSpace = TOPBAR_H + insets.bottom + 16;

    const [headerHeight, setHeaderHeight] = useState(insets.top + 92);
    const headerGap = 8;
    const topInset = headerHeight + headerGap;

    const spinner = isDark ? "rgba(255,255,255,0.92)" : "rgba(15,23,42,0.85)";
    const androidBg = isDark ? "rgba(10,10,10,0.90)" : "rgba(255,255,255,0.95)";

    const [filtersOpen, setFiltersOpen] = useState(false);
    const [addOpen, setAddOpen] = useState(false);

    const [editingId, setEditingId] = useState<string | null>(null);
    const [deleting, setDeleting] = useState<{ id: string; name: string } | null>(null);
    // A deleted row folds away first; once it has, it's dropped from the list
    const [removingId, setRemovingId] = useState<string | null>(null);
    const queryClient = useQueryClient();
    function finishRemove(id: string) {
        removeFromInfinite(queryClient, "incomes-infinite", id);
        setRemovingId(null);
    }

    // The dashboard's Actual/Estimate summary tiles and income-type breakdown
    // rows link here with `source`/`incomeType`/`from`/`to` params so the
    // list lands pre-filtered to what was tapped and the period being viewed.
    const params = useLocalSearchParams<{ source?: string; incomeType?: string; from?: string; to?: string }>();
    const initialSource: IncomeFiltersDraft["source"] =
        params.source === "manual" || params.source === "estimate" ? params.source : "all";
    const initialIncomeType: IncomeFiltersDraft["incomeType"] =
        params.incomeType === "tfn" || params.incomeType === "abn" || params.incomeType === "cash"
            ? params.incomeType
            : "all";
    const initialFrom = typeof params.from === "string" ? params.from : "";
    const initialTo = typeof params.to === "string" ? params.to : "";

    const [draft, setDraft] = useState<IncomeFiltersDraft>({
        source: initialSource,
        incomeType: initialIncomeType,
        from: initialFrom,
        to: initialTo,
        sortBy: "date",
        sortOrder: -1,
    });

    const [applied, setApplied] = useState<IncomeFiltersDraft>({
        source: initialSource,
        incomeType: initialIncomeType,
        from: initialFrom,
        to: initialTo,
        sortBy: "date",
        sortOrder: -1,
    });

    const emptyFilters: IncomeFiltersDraft = {
        source: "all",
        incomeType: "all",
        from: "",
        to: "",
        sortBy: "date",
        sortOrder: -1,
    };

    function isSameFilters(a: IncomeFiltersDraft, b: IncomeFiltersDraft) {
        return (
            a.source === b.source &&
            a.incomeType === b.incomeType &&
            a.from === b.from &&
            a.to === b.to &&
            a.sortBy === b.sortBy &&
            a.sortOrder === b.sortOrder
        );
    }

    const swipeRefs = useRef<Record<string, () => void>>({});
    const openSwipe = useRef<{ id: string; close: () => void } | null>(null);
    function closeOpenSwipe() {
        openSwipe.current?.close?.();
        openSwipe.current = null;
    }

    function closeAllSwipes() {
        Object.values(swipeRefs.current).forEach((close) => close());
        swipeRefs.current = {};
    }

    // Leaving this tab (e.g. cancelling a delete and switching to another
    // tab) shouldn't leave a card stuck swiped open when you come back.
    useEffect(() => {
        if (!isFocused) closeAllSwipes();
    }, [isFocused]);

    function onSwipeStart(nextId: string) {
        if (openSwipe.current && openSwipe.current.id !== nextId) closeOpenSwipe();
    }

    function onSwipeOpen(id: string, closeFn: () => void) {
        Object.entries(swipeRefs.current).forEach(([key, close]) => {
            if (key !== id) close();
        });

        swipeRefs.current[id] = closeFn;
        openSwipe.current = { id, close: closeFn };
    }

    function onSwipeClose(id: string) {
        delete swipeRefs.current[id];
        if (openSwipe.current?.id === id) openSwipe.current = null;
    }

    function openEdit(id: string) {
        closeOpenSwipe();
        setEditingId(id);
    }
    function openDelete(id: string, name: string) {
        // Deliberately not closing the swipe here — keeping the card open
        // makes it clear which item is being deleted while the
        // confirmation is up.
        setDeleting({ id, name });
    }

    const shownErrorRef = useRef<string | null>(null);
    // ✅ infinite query (like cost)
    const q = useInfiniteIncomes({
        limit: PAGE_SIZE,
        source: applied.source === "all" ? undefined : (applied.source as IncomeSource),
        incomeType: applied.incomeType === "all" ? undefined : (applied.incomeType as IncomeType),
        from: applied.from || undefined,
        to: applied.to || undefined,
        sortBy: applied.sortBy,
        sortOrder: applied.sortOrder,
    });

    // Bottom-tab screens stay mounted, so re-tapping the Actual/Estimate
    // dashboard tiles (or an income-type row) with new params doesn't
    // remount this screen — the `useState` initializers above only ran
    // once, on the very first mount. This re-applies the params every time
    // they actually change, so a second visit with a different period or
    // type isn't silently ignored.
    useEffect(() => {
        const hasIncoming = !!(params.source || params.incomeType || params.from || params.to);
        if (!hasIncoming) return;

        const next = (prev: IncomeFiltersDraft): IncomeFiltersDraft => ({
            ...prev,
            source: params.source === "manual" || params.source === "estimate" ? params.source : prev.source,
            incomeType:
                params.incomeType === "tfn" || params.incomeType === "abn" || params.incomeType === "cash"
                    ? params.incomeType
                    : prev.incomeType,
            from: typeof params.from === "string" && params.from ? params.from : prev.from,
            to: typeof params.to === "string" && params.to ? params.to : prev.to,
        });

        setDraft(next);
        setApplied(next);
    }, [params.source, params.incomeType, params.from, params.to]);

    useEffect(() => {
        const rawError = q.error as any;
        const message = loadErrorDetail(rawError);

        if (!message) {
            shownErrorRef.current = null;
            return;
        }

        if (shownErrorRef.current === message) return;

        shownErrorRef.current = message;

        Toast.show({
            type: "error",
            text1: "Couldn't load your income",
            text2: message,
            position: "top",
            visibilityTime: 5000, // goes away by itself; tap or swipe up to close sooner
            onPress: () => Toast.hide(),
        });
    }, [q.error]);
    const rows = q.items;
    const isInitialLoading = q.isLoading && rows.length === 0;
    const filtersActive = !isSameFilters(applied, emptyFilters);

    /** Used by the filter's "Clear all filters" and the empty state's "Clear filters". */
    function clearFilters() {
        const cleared: IncomeFiltersDraft = { ...emptyFilters };
        const shouldRefetch = !isSameFilters(applied, cleared);
        setDraft(cleared);
        setApplied(cleared);
        setFiltersOpen(false);
        if (shouldRefetch) q.refreshTop();
    }

    // Swipe action on expected rows: turns it into received income in one go.
    // A future date moves to today (it can't have been received yet); a past date stays.
    const update = useUpdateIncome();
    function markReceived(item: IncomeRow) {
        const future = new Date(item.date).getTime() > endOfToday();
        update.mutate(
            { id: item._id, payload: { source: "manual", ...(future ? { date: new Date().toISOString() } : {}) } },
            {
                onSuccess: () =>
                    Toast.show({ type: "success", text1: "Marked as received", text2: `${item.name} · ${money(item.amount)}`, position: "top" }),
                onError: (err: any) =>
                    Toast.show({
                        type: "error",
                        text1: "Couldn't update",
                        text2: err?.response?.data?.message || err?.message || "Try again.",
                        position: "top",
                    }),
            }
        );
    }

    async function onRefresh() {
        await refreshUser();
        await q.refreshTop();
    }

    function onEndReached() {
        if (q.hasNextPage && !q.isFetchingNextPage) q.fetchNextPage();
    }

    function ListFooter() {
        if (!q.hasNextPage) return <View style={{ height: 10 }} />;

        if (q.isFetchingNextPage) {
            return (
                <View style={{ paddingTop: 12, paddingBottom: bottomSpace }}>
                    <ActivityIndicator color={spinner} />
                </View>
            );
        }

        return <View style={{ height: 12 }} />;
    }

    return (
        <>
            <View key={remountKey} style={[styles.screen, isDark && { backgroundColor: "#0a0a0a" }]}>
                <GlassView
                    colorScheme={isDark ? "dark" : "light"}
                    onLayout={(e) => {
                        const next = Math.ceil(e.nativeEvent.layout.height);
                        if (next > 0 && next !== headerHeight) setHeaderHeight(next);
                    }}
                    style={[
                        styles.topHeaderGlass,
                        {
                            paddingTop: insets.top + 20,
                            borderBottomColor: isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)",
                        },
                    ]}
                >
                    <View style={[styles.headerRow, { marginBottom: 10 }]}> 
                        <View style={{ flex: 1 }}>
                            <Text style={[typography.headline, { color: isDark ? "rgba(255,255,255,0.92)" : "#0F172A" }]}>
                                Income
                            </Text>
                            <Text style={[typography.footnote, styles.h2, { color: isDark ? "rgba(148,163,184,0.95)" : "#64748B" }]}>
                                Money you've received or expect
                            </Text>
                        </View>

                        <Pressable
                            style={({ pressed }) => [{ opacity: pressed ? 0.75 : 1 }]}
                            onPress={() => {
                                // Start from what's applied, so changes closed with X (not applied) don't linger
                                setDraft(applied);
                                setFiltersOpen(true);
                            }}
                        >
                            <GlassView
                                isInteractive
                                colorScheme={isDark ? "dark" : "light"}
                                style={styles.filterBtn}
                            >
                                <Ionicons
                                    name="options-outline"
                                    size={16}
                                    color={isDark ? "rgba(255,255,255,0.92)" : "#0F172A"}
                                />
                                <Text
                                    style={[
                                        styles.filterBtnText,
                                        { color: isDark ? "rgba(255,255,255,0.92)" : "#0F172A" },
                                    ]}
                                >
                                    Filters
                                </Text>
                            </GlassView>
                        </Pressable>

                        <Pressable
                            style={({ pressed }) => [{ opacity: pressed ? 0.75 : 1 }]}
                            onPress={() => setAddOpen(true)}
                        >
                            <GlassView
                                isInteractive
                                tintColor={accentColor(isDark)}
                                colorScheme={isDark ? "dark" : "light"}
                                style={styles.addBtn}
                            >
                                <Text
                                    style={[
                                        styles.addBtnText,
                                        { color: "#fff" },
                                    ]}
                                >
                                    Add
                                </Text>
                            </GlassView>
                        </Pressable>
                    </View>
                </GlassView>

                {isInitialLoading ? (
                    <View
                        style={{
                            flex: 1,
                            paddingTop: topInset,
                            paddingBottom: bottomSpace,
                        }}
                    >
                        <View style={styles.center}>
                            <ActivityIndicator color={spinner} />
                            <Text style={[typography.footnote, { marginTop: 10, opacity: 0.7, color: isDark ? "rgba(255,255,255,0.92)" : "#0F172A" }]}>
                                Loading income...
                            </Text>
                        </View>
                    </View>
                ) : (
                    <FlatList
                        ref={listRef}
                        // The header floats over the list and we pad for it; iOS would add the status bar again on first show
                        contentInsetAdjustmentBehavior="never"
                        automaticallyAdjustContentInsets={false}
                        style={{ flex: 1 }}
                        data={rows}
                        extraData={removingId}
                        keyExtractor={(item) => item._id}
                        showsVerticalScrollIndicator={false}
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={{
                            paddingTop: topInset,
                            paddingBottom: bottomSpace,
                            flexGrow: 1,
                        }}
                        alwaysBounceVertical
                        bounces
                        onScrollBeginDrag={closeAllSwipes}
                        onMomentumScrollBegin={closeAllSwipes}
                        renderItem={({ item, index }) => {
                            // Day groups only make sense when sorted by date; otherwise rows stand alone.
                            const byDate = applied.sortBy === "date";
                            const [prev, next] = neighbours(rows, index, removingId);
                            const key = groupKey(item);
                            const isFirst = !byDate || !prev || groupKey(prev) !== key;
                            const isLast = !byDate || !next || groupKey(next) !== key;
                            const upcoming = key === "upcoming";
                            return (
                                <RemovableRow removing={item._id === removingId} onRemoved={() => finishRemove(item._id)}>
                                <IncomeCard
                                    item={item}
                                    isDark={isDark}
                                    heading={byDate && isFirst ? (upcoming ? "Upcoming" : dayLabel(item.date)) : null}
                                    isFirst={isFirst}
                                    isLast={isLast}
                                    showDate={!byDate || upcoming}
                                    onPress={openEdit}
                                    onDelete={openDelete}
                                    onMarkReceived={markReceived}
                                    onSwipeStart={onSwipeStart}
                                    onSwipeOpen={onSwipeOpen}
                                    onSwipeClose={onSwipeClose}
                                />
                                </RemovableRow>
                            );
                        }}
                        refreshControl={
                            <RefreshControl
                                refreshing={refreshing || q.isRefetching}
                                onRefresh={onRefresh}
                                tintColor={spinner}
                                colors={[spinner]}
                                progressBackgroundColor={androidBg}
                                progressViewOffset={topInset}
                            />
                        }
                        onEndReached={onEndReached}
                        onEndReachedThreshold={0.6}
                        ListFooterComponent={<ListFooter />}
                        ListEmptyComponent={
                            // Only once loading is done; a failed load shows its error toast instead
                            q.isFetching || q.isError ? null : (
                                <IncomeEmptyState
                                    isDark={isDark}
                                    filtered={filtersActive}
                                    onAdd={() => setAddOpen(true)}
                                    onClearFilters={clearFilters}
                                />
                            )
                        }
                    />
                )}

                <IncomeFilterModal
                    open={filtersOpen}
                    draft={draft}
                    setDraft={setDraft}
                    onClose={() => setFiltersOpen(false)}
                    onClear={clearFilters}
                    onApply={() => {
                        const shouldRefetch = !isSameFilters(applied, draft);
                        setApplied(draft);
                        setFiltersOpen(false);

                        if (shouldRefetch) {
                            q.refreshTop();
                        }
                    }}
                />

                {/* keep your modals same as cost pattern */}
                <AddIncomeModal open={addOpen} onClose={() => setAddOpen(false)} />
                <EditIncomeModal incomeId={editingId} open={!!editingId} onClose={() => setEditingId(null)} />
                <DeleteIncomeModal
                    open={!!deleting}
                    incomeId={deleting?.id ?? null}
                    incomeName={deleting?.name ?? ""}
                    onClose={() => setDeleting(null)}
                    onDeleted={() => deleting && setRemovingId(deleting.id)}
                />
            </View>
        </>
    );
}

const styles = StyleSheet.create({
    screen: { flex: 1, paddingHorizontal: 14 },
    topHeaderGlass: {
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        zIndex: 20,
        paddingHorizontal: 18,
        paddingBottom: 0,
        borderRadius: 18,
        // borderBottomWidth: StyleSheet.hairlineWidth,
    },

    headerRow: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 10,
        paddingBottom: 10,
    },

    h2: { marginTop: 2 },

    addBtn: {
        minHeight: 44,
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderRadius: 14,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
    },
    addBtnText: { ...typography.footnoteEmphasized, color: "#fff" },

    filterBtn: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        minHeight: 44,
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderRadius: 14,
        overflow: "hidden",
    },
    filterBtnText: { ...typography.footnoteEmphasized, color: "#fff" },

    center: { flex: 1, justifyContent: "center", alignItems: "center" },
    empty: { paddingVertical: 28, alignItems: "center" },

    swipeActionsWrap: { width: 76, flexDirection: "row", justifyContent: "space-evenly", alignItems: "center" },
    deleteAction: { justifyContent: "center", alignItems: "center" },
    deleteBtn: { height: 44, width: 44, borderRadius: 14, alignItems: "center", justifyContent: "center", overflow: "hidden" },

    // ---- empty state (same as the cost list) ----
    emptyWrap: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 28, paddingBottom: 40 },
    emptyArt: { width: 240, marginBottom: 28, alignItems: "center" },
    ghostCard: { width: 240, borderRadius: 16, paddingVertical: 4, overflow: "hidden" },
    ghostRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
    ghostSeparator: { position: "absolute", top: 0, left: 52, right: 0, height: StyleSheet.hairlineWidth },
    ghostIcon: { width: 30, height: 30, borderRadius: 8 },
    ghostBar: { height: 8, borderRadius: 4 },
    emptyBadge: {
        position: "absolute",
        bottom: -22,
        width: 56,
        height: 56,
        borderRadius: 28,
        borderWidth: 4,
        alignItems: "center",
        justifyContent: "center",
    },
    emptyBtn: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 20, paddingVertical: 10, paddingHorizontal: 18, borderRadius: 999 },

    // ---- income rows (grouped by day, iOS list style, like the cost list) ----
    dayHeading: { ...typography.footnoteEmphasized, paddingHorizontal: 6, paddingTop: 6, paddingBottom: 7 },
    groupGap: { marginBottom: 16 },
    incomeRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 11, overflow: "hidden" },
    rowSeparator: { position: "absolute", top: 0, left: 60, right: 0, height: StyleSheet.hairlineWidth },
    typeIcon: { width: 34, height: 34, borderRadius: 9, alignItems: "center", justifyContent: "center" },
    typeIconText: { color: "#FFFFFF", fontSize: 10, fontWeight: "800", letterSpacing: 0.2 },
    mid: { flex: 1, minWidth: 0 },
    incomeName: { ...typography.body, fontWeight: "500" },
    secondRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
    incomeSub: { ...typography.footnote, flexShrink: 1 },
    right: { alignItems: "flex-end", maxWidth: 140 },
    incomeAmount: { ...typography.body, fontWeight: "600", fontVariant: ["tabular-nums"] },
    incomeLine: { ...typography.footnote, marginTop: 2 },
});