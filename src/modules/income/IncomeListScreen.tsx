// The Income tab and its "All income" page share this screen.
//   mode "home" (the tab): your pays, paydays to confirm, then just the 2 latest received, and
//                          "See all income" opening the full list.
//   mode "all" (a page in the tab's stack, with a back button): every received income, with filters.
import React, { useEffect, useMemo, useRef, useState } from "react";
import Toast from "react-native-toast-message";
import { loadErrorDetail } from "@/src/lib/loadError";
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
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// Old pill nav bar shell — replaced by the native tab bar at app/(user)/_layout.tsx.
// Kept for reference/rollback, not currently used.
// import DashboardShell from "@/src/modules/shell/DashboardShell";
import { useScrollToTop } from "@/src/hooks/useScrollToTop";
import { usePullRefresh } from "@/src/hooks/usePullRefresh";
import { useRemountOnThemeRefocus } from "@/src/hooks/useRemountOnThemeRefocus";
import { useTheme } from "@/src/context/ThemeContext";
import { useAuth } from "@/src/context/AuthContext";
import { typography } from "@/src/theme/typography";
import { accentColor } from "@/src/theme/accent";

import type { IncomeRow, WaitingIncome } from "@/src/modules/income/api";
import { useIncomeOverview, useInfiniteIncomes } from "@/src/modules/income/hooks/useIncomeApi";
import IncomeTop from "@/src/modules/income/IncomeTop";
import PaysSheet from "@/src/modules/income/PaysSheet";
import ConfirmIncomeModal from "@/src/modules/income/ConfirmIncomeModal";
import { useTokens } from "@/src/modules/cost/AddCostModal";
import Reanimated, { Easing as REasing, FadeIn } from "react-native-reanimated";

import IncomeFilterModal, { IncomeFiltersDraft } from "@/src/modules/income/IncomeFilterModal";
import AddIncomeModal, { type Repeat } from "@/src/modules/income/AddIncomeModal";
import EditIncomeModal from "@/src/modules/income/EditIncomeModal";
import { LargeTitleHeader, headerHeightEstimate, useSafeTop, useSafeBottom, useHeaderFold } from "@/src/components/LargeTitleHeader";
import { APPEAR_AFTER_SHEET, RemovableRow, useAppearingIds } from "@/src/components/RemovableRow";
import { StatusPill } from "@/src/components/StatusPill";
import { neighbours } from "@/src/lib/removeFromInfinite";
import { useRowRemoval } from "@/src/lib/useRowRemoval";
import DeleteIncomeModal from "@/src/modules/income/DeleteIncomeModal";
import { SubpageHeader } from "@/src/modules/profile/ProfileUI";
import { GlassView } from "@/src/components/Glass";

const PAGE_SIZE = 10;
/** How many received incomes the Income tab shows before "See all income" */
const HOME_COUNT = 2;

function money(n: number) {
    if (!Number.isFinite(n)) return "$0.00";
    return `$${n.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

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
/** Which day heading a row belongs under when the list is sorted by date. */
function groupKey(item: IncomeRow) {
    return dayKey(item.date);
}

/**
 * Shown when the list is empty, in the same drawn style as the cost list.
 * Two versions: no income at all (Add income) or a filter hiding everything (Clear filters).
 */
function IncomeEmptyState({
    isDark,
    filtered,
    showSetUp,
    onAdd,
    onSetUpPay,
    onClearFilters,
}: {
    isDark: boolean;
    filtered: boolean;
    /** No pay set up yet: offer it next to Add income */
    showSetUp: boolean;
    onAdd: () => void;
    onSetUpPay: () => void;
    onClearFilters: () => void;
}) {
    const accent = accentColor(isDark);
    const card = isDark ? "#1C1C1E" : "#FFFFFF";
    const bar = isDark ? "rgba(255,255,255,0.10)" : "rgba(60,60,67,0.10)";
    const barSoft = isDark ? "rgba(255,255,255,0.06)" : "rgba(60,60,67,0.06)";
    const text = isDark ? "#FFFFFF" : "#000000";
    const muted = isDark ? "rgba(235,235,245,0.6)" : "rgba(60,60,67,0.6)";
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
                {filtered ? "Nothing in these dates" : "No income yet"}
            </Text>
            <Text style={[typography.subheadline, { color: muted, textAlign: "center", marginTop: 6, maxWidth: 280 }]}>
                {filtered
                    ? "Nothing received in these dates. Try a wider range."
                    : showSetUp
                      ? "Add money you've received, or set up your pay and we'll ask on each payday if it arrived."
                      : "Money you've received will show up here."}
            </Text>

            <View style={styles.emptyBtns}>
                <Pressable
                    onPress={filtered ? onClearFilters : onAdd}
                    style={({ pressed }) => [styles.emptyBtn, { backgroundColor: accent + (isDark ? "33" : "22"), opacity: pressed ? 0.7 : 1 }]}
                    accessibilityRole="button"
                >
                    <Ionicons name={filtered ? "close-circle" : "add-circle"} size={18} color={accent} />
                    <Text style={[typography.subheadlineEmphasized, { color: accent }]}>{filtered ? "Clear filters" : "Add income"}</Text>
                </Pressable>
                {!filtered && showSetUp ? (
                    <Pressable
                        onPress={onSetUpPay}
                        style={({ pressed }) => [styles.emptyBtn, { backgroundColor: accent + (isDark ? "33" : "22"), opacity: pressed ? 0.7 : 1 }]}
                        accessibilityRole="button"
                    >
                        <Ionicons name="calendar" size={17} color={accent} />
                        <Text style={[typography.subheadlineEmphasized, { color: accent }]}>Set up your pay</Text>
                    </Pressable>
                ) : null}
            </View>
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

    const fromPay = !!item.pay;
    const iconBg = isDark ? "rgba(48,209,88,0.22)" : "rgba(52,199,89,0.16)";
    const iconFg = isDark ? "#30D158" : "#248A3D";
    const second = [fromPay ? "Pay" : "One-off", showDate ? shortDate(item.date) : "", item.notes ?? ""].filter(Boolean).join(" · ");

    function renderRightActions(progress: Animated.AnimatedInterpolation<number>, _dragX: Animated.AnimatedInterpolation<number>) {
        // Only transform (scale/translateX) — never opacity here. Opacity on
        // a GlassView ancestor permanently breaks its native rendering on
        // iOS 26.1+ (falls back to flat/colorless).
        const scale = progress.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 1.15, 1], extrapolate: "clamp" });
        const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [18, 0], extrapolate: "clamp" });

        return (
            <View style={styles.swipeActionsWrap}>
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
                        <View style={[styles.deleteBtn, { backgroundColor: "#FF3B30" }]}>
                            <Ionicons name="trash-outline" size={18} color="#fff" />
                        </View>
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

                    <View style={[styles.typeIcon, { backgroundColor: iconBg }]}>
                        <Ionicons name={fromPay ? "briefcase-outline" : "gift-outline"} size={17} color={iconFg} />
                    </View>

                    <View style={styles.mid}>
                        <Text style={[styles.incomeName, { color: T.text }]} numberOfLines={1}>
                            {item.name}
                        </Text>
                        <View style={styles.secondRow}>
                            <Text style={[styles.incomeSub, { color: T.muted }]} numberOfLines={1}>
                                {second}
                            </Text>
                        </View>
                    </View>

                    <View style={styles.right}>
                        <Text style={[styles.incomeAmount, { color: T.text }]}>{money(item.amount)}</Text>
                    </View>
                </Pressable>
            </Swipeable>
        </View>
    );
}

export default function IncomeListScreen({ mode = "home" }: { mode?: "home" | "all" }) {
    const isHome = mode === "home";
    const listRef = useScrollToTop<FlatList>(isHome ? "/income" : "/income/all");
    const remountKey = useRemountOnThemeRefocus();
    const isFocused = useIsFocused();

    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const { refreshUser } = useAuth();

    const insets = useSafeAreaInsets();
    // Right from the first frame, so the empty page's centred message doesn't jump on first visit
    const safeBottom = useSafeBottom();
    const TOPBAR_H = 52;
    const bottomSpace = TOPBAR_H + safeBottom + 16;

    // Starts at the header's real size, so the list doesn't shift when it's first measured
    const safeTop = useSafeTop();
    const [headerHeight, setHeaderHeight] = useState(() => headerHeightEstimate(safeTop));
    const headerGap = 8;
    // The tab's large header floats over the list; the All income header sits above it (like Profile's pages)
    const topInset = isHome ? headerHeight + headerGap : headerGap;

    const spinner = isDark ? "rgba(255,255,255,0.92)" : "rgba(15,23,42,0.85)";
    const androidBg = isDark ? "rgba(10,10,10,0.90)" : "rgba(255,255,255,0.95)";

    const [filtersOpen, setFiltersOpen] = useState(false);
    // Add income sheet: undefined = closed, otherwise what Repeats starts on
    const [addRepeat, setAddRepeat] = useState<Repeat | undefined>(undefined);
    const [different, setDifferent] = useState<WaitingIncome | null>(null);
    const [paysOpen, setPaysOpen] = useState(false);
    const T = useTokens(isDark);
    const overview = useIncomeOverview();
    // Coming back to the tab: pick up paydays made since (only if the last look is over 30s old)
    useEffect(() => {
        if (isFocused && overview.isStale) overview.refetch();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isFocused]);

    const [editingId, setEditingId] = useState<string | null>(null);
    const [deleting, setDeleting] = useState<{ id: string; name: string } | null>(null);
    // A deleted row folds away first; once it has, it's dropped from the list
    // Rows being deleted (any number at once): locked while the server works, then folding away
    const removal = useRowRemoval("incomes-infinite");

    // The dashboard links here with `from`/`to` so the list lands on the period being viewed.
    const params = useLocalSearchParams<{ from?: string; to?: string }>();
    const initialFrom = typeof params.from === "string" ? params.from : "";
    const initialTo = typeof params.to === "string" ? params.to : "";

    const [draft, setDraft] = useState<IncomeFiltersDraft>({
        from: initialFrom,
        to: initialTo,
        sortBy: "date",
        sortOrder: -1,
    });

    const [applied, setApplied] = useState<IncomeFiltersDraft>({
        from: initialFrom,
        to: initialTo,
        sortBy: "date",
        sortOrder: -1,
    });

    const emptyFilters: IncomeFiltersDraft = {
        from: "",
        to: "",
        sortBy: "date",
        sortOrder: -1,
    };

    function isSameFilters(a: IncomeFiltersDraft, b: IncomeFiltersDraft) {
        return (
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
        status: "received",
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
        const hasIncoming = !!(params.from || params.to);
        if (!hasIncoming) return;

        const next = (prev: IncomeFiltersDraft): IncomeFiltersDraft => ({
            ...prev,
            from: typeof params.from === "string" && params.from ? params.from : prev.from,
            to: typeof params.to === "string" && params.to ? params.to : prev.to,
        });

        setDraft(next);
        setApplied(next);
    }, [params.from, params.to]);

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
    const allRows = q.items;
    // The tab shows just the latest few; the rest are behind "See all income"
    const rows = isHome ? allRows.slice(0, HOME_COUNT) : allRows;
    const hasMore = isHome && (allRows.length > HOME_COUNT || !!q.hasNextPage);
    const isInitialLoading = q.isLoading && rows.length === 0;
    // New rows (just added) open up and push the rest down, instead of popping in
    const appearing = useAppearingIds(
        rows.map((r: any) => String(r._id)),
        { ready: !q.isLoading && !(q as any).isPlaceholderData, resetKey: JSON.stringify(applied), moreToLoad: !!q.hasNextPage }
    );
    const filtersActive = !isSameFilters(applied, emptyFilters);
    // Brand new: nothing received yet. The big empty state below shows (with "Set up your pay" when there's no pay).
    const noPaysYet = !!overview.data && overview.data.pays.length === 0 && overview.data.upcoming.length === 0;
    const noIncomeYet = noPaysYet && rows.length === 0 && !filtersActive && !q.isFetching && !q.isError;

    /** Used by the filter's "Clear all filters" and the empty state's "Clear filters". */
    function clearFilters() {
        const cleared: IncomeFiltersDraft = { ...emptyFilters };
        const shouldRefetch = !isSameFilters(applied, cleared);
        setDraft(cleared);
        setApplied(cleared);
        setFiltersOpen(false);
        if (shouldRefetch) q.refreshTop();
    }

    // The spinner shows only while you pull to refresh. Background refreshes update quietly; showing
    // the spinner for them could leave the list pushed down under the header on iOS.
    // usePullRefresh also slides the list back if iOS leaves it short of the top (a gap under the header)
    // The subtitle folds up while you scroll down, with a small bounce
    const fold = useHeaderFold();
    const { pulling, onRefresh, onScroll, onDragStart, onDragEnd, onRest } = usePullRefresh(listRef, async () => {
        await refreshUser();
        await Promise.all([q.refreshTop(), overview.refetch()]);
    });

    /** + : one "Add income" form; Repeats says whether it's one-off money or a pay */
    function openAdd() {
        setAddRepeat("never");
    }

    function onEndReached() {
        if (isHome) return;
        if (q.hasNextPage && !q.isFetchingNextPage) q.fetchNextPage();
    }

    function ListFooter() {
        if (isHome) {
            if (!hasMore) return <View style={{ height: 10 }} />;
            return (
                <Pressable
                    onPress={() => router.push("/income/all" as any)}
                    style={({ pressed }) => [
                        styles.seeAll,
                        { backgroundColor: pressed ? (isDark ? "#2C2C2E" : "#E5E5EA") : isDark ? "#1C1C1E" : "#FFFFFF" },
                    ]}
                    accessibilityRole="button"
                >
                    <View style={[styles.rowSeparator, { backgroundColor: isDark ? "rgba(84,84,88,0.6)" : "rgba(60,60,67,0.18)", left: 14 }]} />
                    <Text style={[typography.body, { color: accentColor(isDark), flex: 1 }]}>See all income</Text>
                    <Ionicons name="chevron-forward" size={16} color={isDark ? "rgba(235,235,245,0.3)" : "rgba(60,60,67,0.3)"} />
                </Pressable>
            );
        }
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
                {isHome ? (
                    <LargeTitleHeader
                        title="Income"
                        subtitle={"Your pay and other money"}
                        isDark={isDark}
                        onHeight={setHeaderHeight}
                        compact={fold.compact}
                        actions={[{ icon: "add", label: "Add income", primary: true, onPress: openAdd }]}
                    />
                ) : (
                    <View style={styles.subHeaderWrap} onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}>
                        <SubpageHeader
                            title="All income"
                            backLabel="Income"
                            isDark={isDark}
                            right={
                                <Pressable
                                    onPress={() => {
                                        // Start from what's applied, so changes closed with X (not applied) don't linger
                                        setDraft(applied);
                                        setFiltersOpen(true);
                                    }}
                                    hitSlop={8}
                                    accessibilityRole="button"
                                    accessibilityLabel="Filters"
                                >
                                    <GlassView isInteractive colorScheme={isDark ? "dark" : "light"} style={styles.filterPill}>
                                        <Ionicons name="options-outline" size={20} color={filtersActive ? accentColor(isDark) : isDark ? "#FFFFFF" : "#000000"} />
                                    </GlassView>
                                </Pressable>
                            }
                        />
                    </View>
                )}

                {removal.pillText !== null ? (
                    <StatusPill text={removal.pillText} isDark={isDark} top={isHome ? topInset : headerHeight + headerGap} />
                ) : null}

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
                        extraData={removal.stateKey}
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
                        onScrollBeginDrag={() => {
                            onDragStart();
                            closeAllSwipes();
                        }}
                        scrollEventThrottle={16}
                        onScroll={(e) => {
                            onScroll(e);
                            fold.onScroll(e);
                        }}
                        onScrollEndDrag={onDragEnd}
                        onMomentumScrollEnd={onRest}
                        onMomentumScrollBegin={closeAllSwipes}
                        ListHeaderComponent={
                            !isHome ? null : <IncomeTop
                                data={overview.data}
                                loading={overview.isLoading}
                                T={T}
                                isDark={isDark}
                                onDifferent={setDifferent}
                                onSetUpPay={() => setAddRepeat("fortnightly")}
                                onOpenPays={() => setPaysOpen(true)}
                                showReceivedHeading={rows.length > 0 || filtersActive}
                                hideSetUp={noIncomeYet}
                            />
                        }
                        renderItem={({ item, index }) => {
                            // The tab: the latest few in one card (date in each row), "See all income" closing it.
                            // The full list: day groups when sorted by date; otherwise rows stand alone.
                            const byDate = !isHome && applied.sortBy === "date";
                            const [prev, next] = neighbours(rows, index, removal.removingIds);
                            const key = groupKey(item);
                            const isFirst = isHome ? !prev : !byDate || !prev || groupKey(prev) !== key;
                            const isLast = isHome ? !next && !hasMore : !byDate || !next || groupKey(next) !== key;
                            return (
                                <RemovableRow removing={removal.isRemoving(item._id)} onRemoved={() => removal.finishRemove(item._id)} locked={removal.isLocked(item._id)} appearing={appearing.has(String(item._id))} appearDelay={APPEAR_AFTER_SHEET}>
                                <IncomeCard
                                    item={item}
                                    isDark={isDark}
                                    heading={byDate && isFirst ? dayLabel(item.date) : null}
                                    isFirst={isFirst}
                                    isLast={isLast}
                                    showDate={isHome || !byDate}
                                    onPress={openEdit}
                                    onDelete={openDelete}
                                    onSwipeStart={onSwipeStart}
                                    onSwipeOpen={onSwipeOpen}
                                    onSwipeClose={onSwipeClose}
                                />
                                </RemovableRow>
                            );
                        }}
                        refreshControl={
                            <RefreshControl
                                refreshing={pulling}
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
                                    showSetUp={isHome && noPaysYet}
                                    onAdd={openAdd}
                                    onSetUpPay={() => setAddRepeat("fortnightly")}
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
                <AddIncomeModal open={addRepeat !== undefined} initialRepeat={addRepeat} onClose={() => setAddRepeat(undefined)} />
                <PaysSheet open={paysOpen} data={overview.data} onClose={() => setPaysOpen(false)} />
                <ConfirmIncomeModal item={different} onClose={() => setDifferent(null)} />
                <EditIncomeModal incomeId={editingId} open={!!editingId} onClose={() => setEditingId(null)} />
                <DeleteIncomeModal
                    open={!!deleting}
                    incomeId={deleting?.id ?? null}
                    incomeName={deleting?.name ?? ""}
                    onClose={() => setDeleting(null)}
                    onDeleting={(id) => removal.onDeleting(id, deleting?.id === id ? deleting.name : "")}
                    onDeleted={removal.onDeleted}
                    onFailed={removal.onFailed}
                />
            </View>
        </>
    );
}

const styles = StyleSheet.create({
    screen: { flex: 1, paddingHorizontal: 14 },





    center: { flex: 1, justifyContent: "center", alignItems: "center" },
    empty: { paddingVertical: 28, alignItems: "center" },

    seeAll: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, minHeight: 48, borderBottomLeftRadius: 14, borderBottomRightRadius: 14, overflow: "hidden", marginBottom: 16 },
    subHeaderWrap: { marginHorizontal: -14 },
    filterPill: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", overflow: "hidden" },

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
    emptyBtns: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 10 },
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