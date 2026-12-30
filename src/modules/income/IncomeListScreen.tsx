// The Income tab: your pays and paydays to confirm at the top, then every received income in one list
// that loads more as you scroll (day groups when sorted by date). Filters and + in the header.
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

import { Ionicons } from "@/src/components/Icon";
import { Swipeable } from "react-native-gesture-handler";
import { useIsFocused } from "@react-navigation/native";
import { useLocalSearchParams } from "expo-router";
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

import type { IncomeOverview, IncomeRow, WaitingIncome } from "@/src/modules/income/api";
import { useIncomeOverview, useIncomeSaving, useInfiniteIncomes } from "@/src/modules/income/hooks/useIncomeApi";
import { useQueryClient } from "@tanstack/react-query";
import { isTempId, noAnswer, tagsInCachedLists } from "@/src/lib/optimisticSave";
import { showSaveFailed } from "@/src/lib/saveFailed";
import { removeFromInfinite } from "@/src/lib/removeFromInfinite";
import { isAlreadyGone } from "@/src/lib/useRowRemoval";
import { tagInOverview } from "@/src/modules/income/optimistic";
import IncomeTop from "@/src/modules/income/IncomeTop";
import PaysSheet from "@/src/modules/income/PaysSheet";
import ConfirmIncomeModal, { type ConfirmDraft, type ConfirmFailure } from "@/src/modules/income/ConfirmIncomeModal";
import { useTokens } from "@/src/modules/cost/AddCostModal";
import Reanimated, { Easing as REasing, FadeIn } from "react-native-reanimated";

import IncomeFilterModal, { IncomeFiltersDraft } from "@/src/modules/income/IncomeFilterModal";
import AddIncomeModal, { type AddIncomeDraft, type AddIncomeFailure, type Repeat } from "@/src/modules/income/AddIncomeModal";
import EditIncomeModal, { type EditIncomeDraft, type EditIncomeFailure } from "@/src/modules/income/EditIncomeModal";
import { LargeTitleHeader, headerHeightEstimate, useSafeTop, useSafeBottom, useHeaderFold } from "@/src/components/LargeTitleHeader";
import { APPEAR_AFTER_SHEET, RemovableRow, useAppearingIds } from "@/src/components/RemovableRow";
import { StatusPill } from "@/src/components/StatusPill";
import { useWaitingSaves, waitingText } from "@/src/lib/offlineSaves";
import { neighbours } from "@/src/lib/removeFromInfinite";
import { useRowRemoval } from "@/src/lib/useRowRemoval";
import DeleteIncomeModal from "@/src/modules/income/DeleteIncomeModal";

const PAGE_SIZE = 10;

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
/**
 * A row's key in the list: the phone's tag for income it added, else its id. The row shown while saving
 * and the real one from the server share the tag, so the row stays put instead of popping in again.
 */
function rowKey(item: IncomeRow): string {
    return String(item.clientId || item._id);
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
    waiting,
}: {
    item: IncomeRow;
    /** Added with no internet and not sent yet: faded, "Waiting for internet" */
    waiting?: boolean;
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
    const second = waiting
        ? "Waiting for internet"
        : [fromPay ? "Pay" : "One-off", showDate ? shortDate(item.date) : "", item.notes ?? ""].filter(Boolean).join(" · ");
    const faded = waiting ? { opacity: 0.5 } : null;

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

                    <View style={[styles.typeIcon, { backgroundColor: iconBg }, faded]}>
                        <Ionicons name={fromPay ? "briefcase-outline" : "gift-outline"} size={17} color={iconFg} />
                    </View>

                    <View style={styles.mid}>
                        <Text style={[styles.incomeName, { color: T.text }, faded]} numberOfLines={1}>
                            {item.name}
                        </Text>
                        <View style={styles.secondRow}>
                            <Text style={[styles.incomeSub, { color: T.muted }]} numberOfLines={1}>
                                {second}
                            </Text>
                        </View>
                    </View>

                    <View style={[styles.right, faded]}>
                        <Text style={[styles.incomeAmount, { color: T.text }]}>{money(item.amount)}</Text>
                    </View>
                </Pressable>
            </Swipeable>
        </View>
    );
}

export default function IncomeListScreen() {
    const listRef = useScrollToTop<FlatList>("/income");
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
    // The large header floats over the list
    const topInset = headerHeight + headerGap;

    const spinner = isDark ? "#FFFFFF" : "rgba(15,23,42,0.85)";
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
    /** Try again after a failed save: the sheet opens with what was entered */
    const [addDraft, setAddDraft] = useState<AddIncomeDraft | null>(null);
    const [editDraft, setEditDraft] = useState<EditIncomeDraft | null>(null);
    const [differentDraft, setDifferentDraft] = useState<ConfirmDraft["form"] | null>(null);
    const queryClient = useQueryClient();
    // Income saving on the server right now (the list already shows it): "Saving …" pill
    const saving = useIncomeSaving();
    const savingIds = new Set(saving.ids);
    // Added with no internet: waiting to be sent ("No internet: 2 waiting to send", faded rows)
    const waiting = useWaitingSaves("income-save");
    const waitText = waitingText(waiting.count);
    const isWaiting = (item?: { clientId?: string | null }) => !!item?.clientId && waiting.tags.has(String(item.clientId));
    const savingText =
        saving.names.length === 0
            ? null
            : saving.names.length === 1
              ? saving.names[0]
                  ? `Saving ${saving.names[0]}…`
                  : "Saving…"
              : `Saving ${saving.names.length} changes…`;
    const [deleting, setDeleting] = useState<{ id: string; name: string } | null>(null);
    // A deleted row folds away first; once it has, it's dropped from the list
    // Rows being deleted (any number at once): locked while the server works, then folding away
    const removal = useRowRemoval("incomes-infinite");

    // The dashboard links here with `from`/`to` so the list lands on the period being viewed.
    const params = useLocalSearchParams<{ from?: string; to?: string; opened?: string }>();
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

    /**
     * Income still on its way to the server (new, or just changed) can't be opened or deleted yet: opening
     * it would show it as it was before (or not find it at all). Says so and returns true.
     */
    function stillSaving(id: string): boolean {
        if (!isTempId(id) && !savingIds.has(String(id))) return false;
        const row = rows.find((r: IncomeRow) => String(r._id) === String(id));
        const name = row?.name;
        const text1 = isWaiting(row as any)
            ? name ? `${name} will be sent when you're back online` : "Waiting for internet"
            : name ? `Still saving ${name}…` : "Still saving…";
        Toast.show({ type: "info", text1, position: "top", visibilityTime: 2000, onPress: () => Toast.hide() });
        return true;
    }

    function openEdit(id: string) {
        closeOpenSwipe();
        if (stillSaving(id)) return;
        setEditDraft(null);
        setEditingId(id);
    }
    function openDelete(id: string, name: string) {
        if (stillSaving(id)) {
            closeOpenSwipe();
            return;
        }
        // Deliberately not closing the swipe here — keeping the card open
        // makes it clear which item is being deleted while the
        // confirmation is up.
        setDeleting({ id, name });
    }

    /** Look again after a save that got no answer: did it land after all? (Its tag is then in a list.) */
    async function landedAnyway(tag: string) {
        await Promise.all([
            queryClient.refetchQueries({ queryKey: ["incomes-infinite"], type: "active" }),
            queryClient.refetchQueries({ queryKey: ["income-overview"] }),
        ]).catch(() => {});
        return tagsInCachedLists(queryClient, ["incomes-infinite"], [tag]) || tagInOverview(queryClient.getQueryData<IncomeOverview>(["income-overview"]), tag);
    }

    /** New income or a new pay couldn't be saved: it's already gone again, so say why, with Try again */
    async function onAddFailed({ name, repeating, draft, error }: AddIncomeFailure) {
        if (noAnswer(error) && (await landedAnyway(draft.clientId))) return;
        showSaveFailed(`Couldn't save ${name || (repeating ? "your pay" : "your income")}`, error, () => {
            closeOpenSwipe();
            setAddDraft(draft);
            setAddRepeat(draft.form.repeat);
        });
    }

    /** An edit couldn't be saved: the row is already back as it was, so say why, with Try again */
    function onEditFailed({ id, name, draft, error }: EditIncomeFailure) {
        const label = name || "this income";
        if (isAlreadyGone(error)) {
            // Deleted (on another phone) before the change reached the server
            removeFromInfinite(queryClient, "incomes-infinite", id);
            Toast.show({ type: "error", text1: `${label} was already deleted`, text2: "It was deleted before your change was saved.", position: "top", visibilityTime: 5000, onPress: () => Toast.hide() });
            return;
        }
        showSaveFailed(`Couldn't save ${label}`, error, () => {
            closeOpenSwipe();
            setEditDraft(draft);
            setEditingId(id);
        });
    }

    /** "What arrived?" couldn't be saved: the payday is back under "check your pay"; Try again reopens it */
    async function onDifferentFailed({ draft, error }: ConfirmFailure) {
        if (noAnswer(error)) {
            await queryClient.refetchQueries({ queryKey: ["income-overview"] }).catch(() => {});
            const ov = queryClient.getQueryData<IncomeOverview>(["income-overview"]);
            if (ov && !ov.toConfirm.some((i) => i._id === draft.item._id)) return;
        }
        showSaveFailed(`Couldn't save ${draft.item.name}`, error, () => {
            setDifferentDraft(draft.form);
            setDifferent(draft.item);
        });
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

    // Bottom-tab screens stay mounted, so tapping Income on the dashboard again
    // doesn't remount this screen — the `useState` initializers above only ran
    // once, on the very first mount. This applies the dates on every tap
    // (`opened` is new each time), so tapping again after clearing the filter
    // works too. The sort order is kept.
    useEffect(() => {
        const hasIncoming = !!(params.from || params.to);
        if (!hasIncoming) return;

        const next = (prev: IncomeFiltersDraft): IncomeFiltersDraft => ({
            ...prev,
            from: typeof params.from === "string" ? params.from : "",
            to: typeof params.to === "string" ? params.to : "",
        });

        setDraft(next);
        setApplied(next);
        listRef.current?.scrollToOffset({ offset: 0, animated: false });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [params.from, params.to, params.opened]);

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
    // New rows (just added) open up and push the rest down, instead of popping in
    const appearing = useAppearingIds(
        rows.map((r: IncomeRow) => rowKey(r)),
        { ready: !q.isLoading && !(q as any).isPlaceholderData, resetKey: JSON.stringify(applied), moreToLoad: !!q.hasNextPage }
    );
    const filtersActive = !isSameFilters(applied, emptyFilters);
    // Shown in the header while a filter is hiding something; a different sort order hides nothing
    const filterOn = !!applied.from || !!applied.to;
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
            <View key={remountKey} style={[styles.screen, isDark && { backgroundColor: "#000000" }]}>
                <LargeTitleHeader
                    title="Income"
                    subtitle={filterOn ? "Filter is on" : "Your pay and other money"}
                    subtitleKey={filterOn ? "filtered" : "all"}
                    subtitleFrom={filterOn ? 1 : -1}
                    isDark={isDark}
                    onHeight={setHeaderHeight}
                    compact={fold.compact}
                    actions={[
                        {
                            icon: "options-outline",
                            label: "Filters",
                            active: filterOn,
                            // Start from what's applied, so changes closed with X (not applied) don't linger
                            onPress: () => {
                                setDraft(applied);
                                setFiltersOpen(true);
                            },
                        },
                        { icon: "add", label: "Add income", primary: true, onPress: openAdd },
                    ]}
                />

                {(removal.pillText ?? waitText ?? savingText) !== null ? (
                    <StatusPill
                        text={(removal.pillText ?? waitText ?? savingText)!}
                        offline={!removal.pillText && !!waitText}
                        isDark={isDark}
                        top={topInset}
                    />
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
                            <Text style={[typography.footnote, { marginTop: 10, opacity: 0.7, color: isDark ? "#FFFFFF" : "#000000" }]}>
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
                        keyExtractor={rowKey}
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
                            <IncomeTop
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
                            // Day groups when sorted by date; otherwise rows stand alone
                            const byDate = applied.sortBy === "date";
                            const [prev, next] = neighbours(rows, index, removal.removingIds);
                            const key = groupKey(item);
                            const isFirst = !byDate || !prev || groupKey(prev) !== key;
                            const isLast = !byDate || !next || groupKey(next) !== key;
                            return (
                                <RemovableRow removing={removal.isRemoving(item._id)} onRemoved={() => removal.finishRemove(item._id)} locked={removal.isLocked(item._id)} appearing={appearing.has(rowKey(item))} appearDelay={APPEAR_AFTER_SHEET}>
                                <IncomeCard
                                    item={item}
                                    isDark={isDark}
                                    heading={byDate && isFirst ? dayLabel(item.date) : null}
                                    isFirst={isFirst}
                                    isLast={isLast}
                                    showDate={!byDate}
                                    onPress={openEdit}
                                    onDelete={openDelete}
                                    onSwipeStart={onSwipeStart}
                                    onSwipeOpen={onSwipeOpen}
                                    onSwipeClose={onSwipeClose}
                                    waiting={isWaiting(item as any)}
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
                                    showSetUp={noPaysYet}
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
                <AddIncomeModal
                    open={addRepeat !== undefined}
                    initialRepeat={addRepeat}
                    draft={addDraft}
                    onSaveFailed={onAddFailed}
                    onClose={() => {
                        setAddRepeat(undefined);
                        setAddDraft(null);
                    }}
                />
                <PaysSheet open={paysOpen} data={overview.data} onClose={() => setPaysOpen(false)} />
                <ConfirmIncomeModal
                    item={different}
                    draftForm={differentDraft}
                    onSaveFailed={onDifferentFailed}
                    onClose={() => {
                        setDifferent(null);
                        setDifferentDraft(null);
                    }}
                />
                <EditIncomeModal
                    incomeId={editingId}
                    open={!!editingId}
                    // Filled in straight from the row: it has everything the form needs
                    seed={editingId ? rows.find((r: IncomeRow) => String(r._id) === String(editingId)) ?? null : null}
                    draft={editDraft}
                    onSaveFailed={onEditFailed}
                    onClose={() => {
                        setEditingId(null);
                        setEditDraft(null);
                    }}
                />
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