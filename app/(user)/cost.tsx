// app/cost.tsx
import { BlurView } from "expo-blur";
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

import { Ionicons } from "@/src/components/Icon";
import { CAT as CAT_SHADES, FALLBACK as CAT_FALLBACK } from "@/src/modules/dashboard/components/period/CategorySectionCard";
import { Swipeable } from "react-native-gesture-handler";
import { useIsFocused } from "@react-navigation/native";
import { router, useLocalSearchParams } from "expo-router";

import { useAuth } from "../../src/context/AuthContext";
import { useTheme } from "../../src/context/ThemeContext";
import { typography } from "../../src/theme/typography";
import { accentColor } from "../../src/theme/accent";
// Old pill nav bar shell — replaced by the native tab bar at app/(user)/_layout.tsx.
// Kept for reference/rollback, not currently used.
// import DashboardShell from "../../src/modules/shell/DashboardShell";
import { useScrollToTop } from "../../src/hooks/useScrollToTop";
import { usePullRefresh } from "../../src/hooks/usePullRefresh";
import { useRemountOnThemeRefocus } from "../../src/hooks/useRemountOnThemeRefocus";

import CostFilterModal, { CostFiltersDraft } from "@/src/modules/cost/CostFilterModal";
import AddCostModal, { type AddCostDraft, type AddCostFailure } from "@/src/modules/cost/AddCostModal";
import { isTempCostId } from "@/src/modules/cost/optimistic";
import { useWaitingSaves, waitingText } from "@/src/lib/offlineSaves";
import EditCostModal, { type EditCostDraft, type EditCostFailure } from "@/src/modules/cost/EditCostModal";
import { useQueryClient } from "@tanstack/react-query";
import { showSaveFailed } from "@/src/lib/saveFailed";
import { LargeTitleHeader, headerHeightEstimate, useSafeTop, useSafeBottom, useHeaderFold } from "@/src/components/LargeTitleHeader";
import { APPEAR_AFTER_SHEET, RemovableRow, useAppearingIds } from "@/src/components/RemovableRow";
import { StatusPill } from "@/src/components/StatusPill";
import { neighbours, removeFromInfinite } from "@/src/lib/removeFromInfinite";
import { isAlreadyGone, useRowRemoval } from "@/src/lib/useRowRemoval";
import DeleteCostModal from "@/src/modules/cost/DeleteCostModal";
import type { CostRow } from "../../src/modules/cost/api";
import { useCostsSaving, useInfiniteCosts } from "../../src/modules/cost/hooks/useCostApi";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Reanimated, { Easing as REasing, FadeIn } from "react-native-reanimated";

function money(n: number) {
    if (!Number.isFinite(n)) return "$0.00";
    return `$${n.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// Apple iOS system colors, same palette used for bill category badges in
// BillingSavingsPlannerCard — Cost and Billing share the same category
// taxonomy, so a category should look the same everywhere in the app.
const SYS = {
    green: "#34C759",
    red: "#FF3B30",
    orange: "#FF9500",
    yellow: "#FFCC00",
    indigo: "#5856D6",
    blue: "#007AFF",
    cyan: "#32ADE6",
    teal: "#30B0C7",
    mint: "#00C7BE",
    purple: "#AF52DE",
    pink: "#FF2D55",
    brown: "#A2845E",
    gray: "#8E8E93",
};


/** Apple's colour for the category, in its light or dark shade (the same ones the dashboard uses) */
function catColor(cat: string | null | undefined, isDark: boolean) {
    const m = (cat && CAT_SHADES[cat.toLowerCase()]) || CAT_FALLBACK;
    return isDark ? m.dark : m.light;
}

/**
 * Shown when the list is empty. A small drawing (faded placeholder rows with a badge on top) instead of
 * bare text. Two versions: no costs at all (Add cost) or a filter hiding everything (Clear filters).
 */
function CostsEmptyState({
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
    // Placeholder rows: icon tint and bar widths vary a little so it reads as a list, not a pattern
    const ghostRows = [
        { tint: "#34C759", name: 104, sub: 64, amt: 44 },
        { tint: "#32ADE6", name: 80, sub: 88, amt: 36 },
        { tint: "#FF9500", name: 120, sub: 52, amt: 48 },
    ];

    return (
        <Reanimated.View entering={FadeIn.duration(320).easing(REasing.inOut(REasing.ease))} style={styles.emptyWrap}>
            {/* Drawing */}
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
                    <Ionicons name={filtered ? "funnel-outline" : "receipt-outline"} size={26} color="#FFFFFF" />
                </View>
            </View>

            <Text style={[typography.title3, { color: text, fontWeight: "600", textAlign: "center" }]}>
                {filtered ? "No matching costs" : "No costs yet"}
            </Text>
            <Text style={[typography.subheadline, { color: muted, textAlign: "center", marginTop: 6, maxWidth: 280 }]}>
                {filtered
                    ? "Nothing fits these filters. Try a wider date range or someone else."
                    : "Costs you pay or share in will show up here."}
            </Text>

            <Pressable
                onPress={filtered ? onClearFilters : onAdd}
                style={({ pressed }) => [styles.emptyBtn, { backgroundColor: accent + (isDark ? "33" : "22"), opacity: pressed ? 0.7 : 1 }]}
            >
                <Ionicons name={filtered ? "close-circle" : "add-circle"} size={18} color={accent} />
                <Text style={[typography.subheadlineEmphasized, { color: accent }]}>{filtered ? "Clear filters" : "Add cost"}</Text>
            </Pressable>
        </Reanimated.View>
    );
}

/** Same icons as the Add Cost form's category picker, so a category looks the same everywhere. */
const CAT_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
    groceries: "cart-outline",
    rent: "home-outline",
    utilities: "flash-outline",
    transport: "bus-outline",
    private_transport: "car-outline",
    eating_out: "restaurant-outline",
    shopping: "bag-outline",
    health: "medkit-outline",
    entertainment: "film-outline",
    education: "school-outline",
    subscriptions: "repeat-outline",
    personal_care: "sparkles-outline",
    insurance: "shield-checkmark-outline",
    travel: "airplane-outline",
};
function catIcon(cat: string | null | undefined): keyof typeof Ionicons.glyphMap {
    return CAT_ICONS[String(cat ?? "").toLowerCase()] ?? "pricetag-outline";
}

/** Local calendar day, for grouping rows under day headings. */
/**
 * A row's key in the list: the phone's tag for a cost it added, else its id. A new cost's row shown while
 * saving and the real one from the server share the tag, so the row stays put instead of popping in again.
 */
function rowKey(item: CostRow): string {
    return String(item.clientId || item._id);
}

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
    if (dayKey(d.toISOString()) === dayKey(today.toISOString())) return "Today";
    if (dayKey(d.toISOString()) === dayKey(yesterday.toISOString())) return "Yesterday";
    return d.toLocaleDateString("en-AU", {
        weekday: "short",
        day: "numeric",
        month: "short",
        ...(d.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}),
    });
}
function shortDate(iso: string) {
    return new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
}

/**
 * The second line (who paid, how it's split) and the small line under the price (your share).
 * The list only contains costs you paid or share. Paybacks are settled elsewhere (dashboard balances),
 * so the row just says what part of the cost is yours.
 */
function costPosition(item: CostRow, currentUserId: string | undefined, payerName: string, alone = false) {
    const share = item.includesMe === false ? 0 : item.userShare;
    const line = share > 0 ? `your share ${money(share)}` : "not your share";

    // Older server without who-paid info: no second line.
    if (item.paidBy === undefined) return { who: "", line, mine: share > 0 };

    const paidByMe = !!currentUserId && String(item.paidBy) === String(currentUserId);
    const n = item.sharedCount ?? 0;
    // Nobody to split with: every cost is just yours, so saying so on each row is noise
    if (alone && paidByMe && n <= 1) return { who: "", line, mine: share > 0 };
    let who: string;
    if (paidByMe) {
        if (item.includesMe) who = n <= 1 ? "You paid · just you" : `You paid · split ${n} ways`;
        else who = n === 1 ? "You paid · for 1 person" : `You paid · for ${n} people`;
    } else {
        who = n <= 1 ? `${payerName} paid · for you` : `${payerName} paid · split ${n} ways`;
    }
    return { who, line, mine: share > 0 };
}

function CostCard({
    item,
    isDark,
    currentUserId,
    payerName,
    alone,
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
    item: CostRow;
    /** Added with no internet and not sent yet: faded, "Waiting for internet" */
    waiting?: boolean;
    isDark: boolean;
    currentUserId?: string;
    payerName: string;
    /** No housemates (no house, or alone in one) */
    alone?: boolean;
    /** Day heading to show above this row (first row of a day), or null. */
    heading: string | null;
    /** First / last row of its day group: gets the rounded top / bottom corners. */
    isFirst: boolean;
    isLast: boolean;
    /** When the list isn't sorted by date there are no day headings, so the date goes in the second line. */
    showDate: boolean;
    onPress: (id: string) => void;
    onDelete: (id: string, name: string) => void;
    onSwipeStart: (id: string) => void;
    onSwipeOpen: (id: string, closeFn: () => void) => void;
    onSwipeClose: (id: string) => void;
}) {
    const cc = catColor(item.category, isDark);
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
            secondary: isDark ? "rgba(235,235,245,0.78)" : "rgba(60,60,67,0.82)",
        }),
        [isDark]
    );

    const pos = costPosition(item, currentUserId, payerName, alone);
    // From a house you've left: say which, so it's clear why it can't be changed or deleted
    const pastLabel = item.pastHouse ? `${item.pastHouseName || "Past house"} (left)` : "";
    const second = waiting
        ? "Waiting for internet"
        : [pastLabel, pos.who, showDate ? shortDate(item.date) : ""].filter(Boolean).join(" · ");
    const faded = waiting ? styles.waitingFade : null;
    // Your share reads a touch stronger than "not your share", but both stay grey.
    const lineColor = pos.mine ? T.secondary : T.muted;

    function renderRightActions(
        progress: Animated.AnimatedInterpolation<number>,
        _dragX: Animated.AnimatedInterpolation<number>
    ) {
        // Only transform (scale/translateX) — never opacity here. Opacity on
        // a GlassView ancestor permanently breaks its native rendering on
        // iOS 26.1+ (falls back to flat/colorless).
        const scale = progress.interpolate({
            inputRange: [0, 0.6, 1],
            outputRange: [0, 1.15, 1],
            extrapolate: "clamp",
        });
        const translateX = progress.interpolate({
            inputRange: [0, 1],
            outputRange: [18, 0],
            extrapolate: "clamp",
        });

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
                        hitSlop={10}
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
                enabled={!item.locked && !item.pastHouse}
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
                        styles.costRow,
                        {
                            backgroundColor: pressed ? (isDark ? "#2C2C2E" : "#E5E5EA") : T.row,
                            borderTopLeftRadius: isFirst ? 14 : 0,
                            borderTopRightRadius: isFirst ? 14 : 0,
                            borderBottomLeftRadius: isLast ? 14 : 0,
                            borderBottomRightRadius: isLast ? 14 : 0,
                        },
                    ]}
                >
                    {/* hairline between rows of the same day, inset past the icon like iOS lists */}
                    {!isFirst ? <View style={[styles.rowSeparator, { backgroundColor: T.separator }]} /> : null}

                    <View style={[styles.catIcon, { backgroundColor: cc + (isDark ? "33" : "22") }, faded]}>
                        <Ionicons name={catIcon(item.category)} size={18} color={cc} />
                    </View>

                    <View style={styles.mid}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                            <Text style={[styles.costName, { color: T.text, flexShrink: 1 }, faded]} numberOfLines={1}>
                                {item.name}
                            </Text>
                            {item.locked || item.pastHouse ? (
                                <Ionicons name="lock-closed" size={13} color={T.muted} accessibilityLabel="Locked" />
                            ) : null}
                        </View>
                        {second ? (
                            <Text style={[styles.costWho, { color: T.muted }]} numberOfLines={1}>
                                {second}
                            </Text>
                        ) : null}
                    </View>

                    <View style={[styles.right, faded]}>
                        <Text style={[styles.costAmount, { color: T.text }]}>{money(item.amount)}</Text>
                        <Text style={[styles.costLine, { color: lineColor }]} numberOfLines={1}>
                            {pos.line}
                        </Text>
                    </View>
                </Pressable>
            </Swipeable>
        </View>
    );
}

export default function CostScreen() {

    const listRef = useScrollToTop<FlatList>("/cost");
    const remountKey = useRemountOnThemeRefocus();
    const isFocused = useIsFocused();

    const { user } = useAuth();
    const members = useMemo(() => ((user as any)?.house?.members ?? []), [user]);
    const currentUserId: string | undefined = (user as any)?._id ? String((user as any)._id) : undefined;

    const [filtersOpen, setFiltersOpen] = useState(false);

    const insets = useSafeAreaInsets();
    // Right from the first frame, so the empty page's centred message doesn't jump on first visit
    const safeBottom = useSafeBottom();
    const TOPBAR_H = 52;
    const bottomSpace = TOPBAR_H + safeBottom + 16;
    // Starts at the header's real size, so the list doesn't shift when it's first measured
    const safeTop = useSafeTop();
    const [headerHeight, setHeaderHeight] = useState(() => headerHeightEstimate(safeTop));
    const headerGap = 8;
    const topInset = headerHeight + headerGap;

    const swipeRefs = useRef<Record<string, () => void>>({});

    // The dashboard's Cost summary tile and Expense breakdown rows link here
    // with `category`/`from`/`to` params so the list lands pre-filtered to
    // what was tapped and the period being viewed.
    const params = useLocalSearchParams<{ category?: string; from?: string; to?: string; opened?: string; add?: string; said?: string; split?: string }>();
    const initialCategory = typeof params.category === "string" && params.category ? params.category : "all";
    const initialFrom = typeof params.from === "string" ? params.from : "";
    const initialTo = typeof params.to === "string" ? params.to : "";

    // draft filters (UI)
    const [draft, setDraft] = useState<CostFiltersDraft>({
        paidBy: "all",
        onlyMine: false,
        category: initialCategory,
        from: initialFrom,
        to: initialTo,
        sortBy: "date",
        sortOrder: -1,
    });

    // applied filters (used for query)
    const [applied, setApplied] = useState<CostFiltersDraft>({
        paidBy: "all",
        onlyMine: false,
        category: initialCategory,
        from: initialFrom,
        to: initialTo,
        sortBy: "date",
        sortOrder: -1,
    });

    const emptyFilters: CostFiltersDraft = {
        paidBy: "all",
        onlyMine: false,
        category: "all",
        from: "",
        to: "",
        sortBy: "date",
        sortOrder: -1,
    };

    function isSameFilters(a: CostFiltersDraft, b: CostFiltersDraft) {
        return (
            a.paidBy === b.paidBy &&
            a.onlyMine === b.onlyMine &&
            a.category === b.category &&
            a.from === b.from &&
            a.to === b.to &&
            a.sortBy === b.sortBy &&
            a.sortOrder === b.sortOrder
        );
    }

    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const { refreshUser } = useAuth();

    const spinner = isDark ? "#FFFFFF" : "rgba(15,23,42,0.85)";
    const androidBg = isDark ? "rgba(10,10,10,0.90)" : "rgba(255,255,255,0.95)";

    const [limit] = useState(10);
    const [addOpen, setAddOpen] = useState(false);
    /** What was said to Siri ("Add a cost in OzSave"): the Add cost card opens filled in from it */
    const [siriSaid, setSiriSaid] = useState<string | null>(null);
    /** Who pays as picked on Siri's card, kept over what the sentence said */
    const [siriSplit, setSiriSplit] = useState<string | null>(null);

    // edit modal
    const [editingCostId, setEditingCostId] = useState<string | null>(null);
    /** Try again after a failed save: the sheet opens with the changes that were typed */
    const [editDraft, setEditDraft] = useState<EditCostDraft | null>(null);
    const queryClient = useQueryClient();
    // Costs saving on the server right now (the list already shows them): "Saving …" pill
    const saving = useCostsSaving();
    const savingIds = new Set(saving.editing.map((v) => String(v.id)));
    const savingNames = [...saving.editing.map((v) => v.name ?? ""), ...saving.adding];
    // Added with no internet: waiting to be sent ("No internet: 2 waiting to send", faded rows)
    const waiting = useWaitingSaves("cost-save");
    const waitText = waitingText(waiting.count);
    const isWaiting = (item?: { clientId?: string | null }) => !!item?.clientId && waiting.tags.has(String(item.clientId));
    const savingText =
        savingNames.length === 0
            ? null
            : savingNames.length === 1
              ? savingNames[0]
                  ? `Saving ${savingNames[0]}…`
                  : "Saving…"
              : `Saving ${savingNames.length} costs…`;
    /** Try again after a failed add: the Add sheet opens with what was entered */
    const [addDraft, setAddDraft] = useState<AddCostDraft | null>(null);

    // delete modal
    const [deleting, setDeleting] = useState<{ id: string; name: string } | null>(null);
    // A deleted row folds away first; once it has, it's dropped from the list
    // Rows being deleted (any number at once): locked while the server works, then folding away
    const removal = useRowRemoval("costs-infinite");

    // keep only one swipe open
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
    }

    function onSwipeClose(id: string) {
        delete swipeRefs.current[id];
    }

    /**
     * A cost still on its way to the server (a new one, or an edit) can't be opened or deleted yet: opening
     * it would show it as it was before (or not find it at all). Says so and returns true.
     */
    function stillSaving(id: string): boolean {
        if (!isTempCostId(id) && !savingIds.has(String(id))) return false;
        const row = rows.find((r) => String(r._id) === String(id));
        const name = saving.editing.find((v) => String(v.id) === String(id))?.name ?? row?.name;
        const text1 = isWaiting(row)
            ? name ? `${name} will be sent when you're back online` : "Waiting for internet"
            : name ? `Still saving ${name}…` : "Still saving…";
        Toast.show({ type: "info", text1, position: "top", visibilityTime: 2000, onPress: () => Toast.hide() });
        return true;
    }

    function openEdit(id: string) {
        closeOpenSwipe();
        if (stillSaving(id)) return;
        setEditDraft(null);
        setEditingCostId(id);
    }

    /**
     * New costs couldn't be saved: they've already gone from the list, so say why, with Try again. When no
     * answer came back, the server may have saved them anyway: reload first, and if they're all there, say
     * nothing (they're in the list, and a Try again wouldn't add them twice anyway).
     */
    async function onAddFailed({ names, draft, error }: AddCostFailure) {
        if (!(error as any)?.response) {
            const tags = draft.items.map((it) => it.clientId).filter(Boolean) as string[];
            await queryClient.refetchQueries({ queryKey: ["costs-infinite"], type: "active" }).catch(() => {});
            const seen = new Set<string>();
            for (const [, data] of queryClient.getQueriesData<{ pages: { data: CostRow[] }[] }>({ queryKey: ["costs-infinite"] })) {
                for (const page of data?.pages ?? []) for (const r of page.data ?? []) if (r.clientId) seen.add(r.clientId);
            }
            if (tags.length && tags.every((t) => seen.has(t))) return;
        }
        const label = names.length === 1 ? names[0] || "your cost" : `${names.length} costs`;
        showSaveFailed(`Couldn't save ${label}`, error, () => {
            closeOpenSwipe();
            setAddDraft(draft);
            setAddOpen(true);
        });
    }

    function closeEdit() {
        setEditingCostId(null);
        setEditDraft(null);
    }

    /** An edit couldn't be saved: the row is already back as it was, so say why, with Try again */
    function onEditFailed({ id, name, draft, error }: EditCostFailure) {
        const label = name || "this cost";
        if (isAlreadyGone(error)) {
            // Deleted (by a housemate, or on another phone) before the change reached the server
            removeFromInfinite(queryClient, "costs-infinite", id);
            Toast.show({ type: "error", text1: `${label} was already deleted`, text2: "Someone deleted it before your change was saved.", position: "top", visibilityTime: 5000, onPress: () => Toast.hide() });
            return;
        }
        showSaveFailed(`Couldn't save ${label}`, error, () => {
            closeOpenSwipe();
            setEditDraft(draft);
            setEditingCostId(id);
        });
    }

    function openDelete(id: string, name: string) {
        closeOpenSwipe();
        if (stillSaving(id)) return;
        setDeleting({ id, name });
    }

    function closeDelete() {
        setDeleting(null);
    }
    const q = useInfiniteCosts({
        limit,
        paidBy: applied.paidBy === "all" ? undefined : applied.paidBy,
        isOnlyUserCost: applied.onlyMine ? true : undefined,
        // Cursor mode wants the literal "all" to clear the filter, not an
        // omitted param — unlike paidBy above, always send this one.
        category: applied.category,
        from: applied.from || undefined,
        to: applied.to || undefined,
        sortBy: applied.sortBy,
        sortOrder: applied.sortOrder,
    } as any);

    // Bottom-tab screens stay mounted, so re-tapping the Cost dashboard tile
    // or an Expense breakdown category row doesn't remount this screen — the
    // `useState` initializer above only ran once, on the very first mount.
    // This applies `category`/`from`/`to` on every tap (`opened` is new each
    // time), so tapping the same tile again after clearing the filter works,
    // and nothing left over from an earlier filter hides costs. Only the sort
    // order is kept.
    useEffect(() => {
        if (!params.category && !params.from && !params.to) return;

        const next = (prev: CostFiltersDraft): CostFiltersDraft => ({
            ...emptyFilters,
            sortBy: prev.sortBy,
            sortOrder: prev.sortOrder,
            category: typeof params.category === "string" && params.category ? params.category : "all",
            from: typeof params.from === "string" ? params.from : "",
            to: typeof params.to === "string" ? params.to : "",
        });

        setDraft(next);
        setApplied(next);
        listRef.current?.scrollToOffset({ offset: 0, animated: false });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [params.category, params.from, params.to, params.opened]);

    // From Siri: open Add cost with what was said (`opened` is new each time, so asking again works)
    useEffect(() => {
        if (params.add !== "1") return;
        const said = typeof params.said === "string" ? params.said : "";
        setSiriSaid(said || null);
        setSiriSplit(typeof params.split === "string" && params.split ? params.split : null);
        setAddOpen(true);
        router.setParams({ add: undefined, said: undefined, split: undefined } as any);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [params.add, params.opened]);

    const shownErrorRef = useRef<string | null>(null);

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
            text1: "Couldn't load your costs",
            text2: message,
            position: "top",
            visibilityTime: 5000, // goes away by itself; tap or swipe up to close sooner
            onPress: () => Toast.hide(),
        });
    }, [q.error]);

    const rows: CostRow[] = useMemo(() => {
        const pages = q.data?.pages ?? [];
        const all = pages.flatMap((p: any) => p.data ?? []);

        const map = new Map<string, CostRow>();
        for (const r of all) map.set(String(r._id), r); // later wins
        return Array.from(map.values());
    }, [q.data]);

    const isInitialLoading = q.isLoading && rows.length === 0;
    // New rows (just added) open up and push the rest down, instead of popping in
    const appearing = useAppearingIds(
        rows.map((r) => rowKey(r)),
        { ready: !q.isLoading && !(q as any).isPlaceholderData, resetKey: JSON.stringify(applied), moreToLoad: !!q.hasNextPage }
    );
    const filtersActive = !isSameFilters(applied, emptyFilters);
    // Shown in the header while a filter is hiding something; a different sort order hides nothing
    const filterOn = applied.paidBy !== "all" || applied.onlyMine || applied.category !== "all" || !!applied.from || !!applied.to;

    /** Used by the filter's "Clear all filters" and the empty state's "Clear filters". */
    function clearFilters() {
        const cleared: CostFiltersDraft = { ...emptyFilters };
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
        await q.refreshTop();
    });

    function onEndReached() {
        if (q.hasNextPage && !q.isFetchingNextPage) q.fetchNextPage();
    }

    function ListFooter() {
        // Nothing to load
        if (!q.hasNextPage) return <View style={{ height: 10 }} />;

        // Show spinner while fetching next page
        if (q.isFetchingNextPage) {
            return (
                <View style={{ paddingTop: 12, paddingBottom: bottomSpace }}>
                    <ActivityIndicator color={spinner} />
                </View>
            );
        }

        // Not currently loading, but reserve a little space
        return <View style={{ height: 12 }} />;
    }

    return (
        <>
            <View key={remountKey} style={[styles.screen, isDark && { backgroundColor: "#000000" }]}>
                <LargeTitleHeader
                    title="Costs"
                    subtitle={filterOn ? "Filter is on" : "Costs you paid or share in"}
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
                        { icon: "add", label: "Add costs", primary: true, onPress: () => setAddOpen(true) },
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
                            <Text
                                style={[
                                    typography.footnote,
                                    { marginTop: 10, opacity: 0.7, color: isDark ? "#FFFFFF" : "#000000" },
                                ]}
                            >
                                Loading costs...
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
                        renderItem={({ item, index }) => {
                            // Day groups only make sense when sorted by date; otherwise rows stand alone.
                            const byDate = applied.sortBy === "date";
                            const [prev, next] = neighbours(rows, index, removal.removingIds);
                            const isFirst = !byDate || !prev || dayKey(prev.date) !== dayKey(item.date);
                            const isLast = !byDate || !next || dayKey(next.date) !== dayKey(item.date);
                            const payer = members.find((m: any) => String(m._id) === String(item.paidBy));
                            return (
                            <RemovableRow removing={removal.isRemoving(item._id)} onRemoved={() => removal.finishRemove(item._id)} locked={removal.isLocked(item._id)} appearing={appearing.has(rowKey(item))} appearDelay={APPEAR_AFTER_SHEET}>
                            <CostCard
                                item={item}
                                isDark={isDark}
                                currentUserId={currentUserId}
                                payerName={String(payer?.name || (item as any).paidByName || "Someone").split(" ")[0]}
                                alone={members.length <= 1}
                                heading={byDate && isFirst ? dayLabel(item.date) : null}
                                isFirst={isFirst}
                                isLast={isLast}
                                showDate={!byDate}
                                onPress={openEdit}
                                onDelete={openDelete}
                                onSwipeStart={onSwipeStart}
                                onSwipeOpen={onSwipeOpen}
                                onSwipeClose={onSwipeClose}
                                waiting={isWaiting(item)}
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
                                <CostsEmptyState
                                    isDark={isDark}
                                    filtered={filtersActive}
                                    onAdd={() => setAddOpen(true)}
                                    onClearFilters={clearFilters}
                                />
                            )
                        }
                    />
                )}

                <CostFilterModal
                    open={filtersOpen}
                    members={members}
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

                <AddCostModal
                    open={addOpen}
                    spoken={siriSaid}
                    spokenSplit={siriSplit}
                    draft={addDraft}
                    onSaveFailed={onAddFailed}
                    onClose={() => { setAddOpen(false); setSiriSaid(null); setSiriSplit(null); setAddDraft(null); }}
                />

                <EditCostModal open={!!editingCostId} costId={editingCostId} draft={editDraft} onClose={closeEdit} onSaveFailed={onEditFailed} />

                <DeleteCostModal
                    open={!!deleting}
                    costId={deleting?.id ?? null}
                    costName={deleting?.name ?? ""}
                    onClose={closeDelete}
                    onDeleting={(id) => removal.onDeleting(id, deleting?.id === id ? deleting.name : "")}
                    onDeleted={removal.onDeleted}
                    onFailed={(id, { name, error }) => {
                        // The row has opened back up; say why, and Try again asks to delete it again
                        removal.onFailed(id);
                        showSaveFailed(`Couldn't delete ${name || "this cost"}`, error, () => openDelete(id, name));
                    }}
                />
            </View>
        </>
    );
}

const styles = StyleSheet.create({
    /** A row added with no internet, not sent yet */
    waitingFade: { opacity: 0.5 },
    screen: { flex: 1, paddingHorizontal: 14 },


    center: { flex: 1, justifyContent: "center", alignItems: "center" },
    empty: { paddingVertical: 28, alignItems: "center" },

    cardWrap: { marginBottom: 12, borderRadius: 18 },

    card: {
        borderRadius: 18,
        overflow: "hidden",
        // borderWidth: StyleSheet.hairlineWidth,
        padding: 14,
        position: "relative",
    },

    cardTopRow: { flexDirection: "row", alignItems: "flex-start" },
    cardTitle: { fontSize: 16, fontWeight: "800", letterSpacing: -0.1 },
    chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
    chipText: { fontSize: 12, fontWeight: "700" },

    cardBottomRow: {
        marginTop: 12,
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "baseline",
    },
    amount: { fontSize: 18, fontWeight: "700", letterSpacing: -0.3 },

    swipeActionsWrap: {
        width: 76,
        justifyContent: "center",
        alignItems: "center",
    },
    deleteAction: {
        justifyContent: "center",
        alignItems: "center",
    },
    deleteBtn: {
        height: 44,
        width: 44,
        borderRadius: 14,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
    },

    row: {
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
    },

    avatar: {
        height: 44,
        width: 44,
        borderRadius: 16,
        alignItems: "center",
        justifyContent: "center",
        // borderWidth: StyleSheet.hairlineWidth,
    },

    mid: {
        flex: 1,
        minWidth: 0,
    },

    TextHero: { ...typography.bodyEmphasized },

    subText: {
        ...typography.caption1,
        fontWeight: "700",
        marginTop: 3,
    },

    miniStatsRow: {
        marginTop: 10,
        flexDirection: "row",
        gap: 8,
        flexWrap: "wrap",
    },

    catBadge: {
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
    },

    catBadgeText: {
        ...typography.caption1,
        fontWeight: "700",
    },

    rightBadge: {
        width: 88,
        borderRadius: 18,
        paddingVertical: 10,
        paddingHorizontal: 10,
        alignItems: "flex-end",
        justifyContent: "center",
    },

    badgeTop: {
        ...typography.caption2,
        fontWeight: "800",
        opacity: 0.9,
    },

    badgeBottom: {
        ...typography.caption1,
        fontWeight: "700",
        marginTop: 4,
    },

    rightBubble: {
        position: "absolute",
        right: -24,
        top: -18,
        width: 170,
        height: 170,
        borderRadius: 999,
        transform: [{ rotate: "18deg" }],
    },

    // ---- empty state ----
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

    // ---- cost rows (grouped by day, iOS list style) ----
    dayHeading: { ...typography.footnoteEmphasized, paddingHorizontal: 6, paddingTop: 6, paddingBottom: 7 },
    groupGap: { marginBottom: 16 },
    costRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingHorizontal: 14,
        paddingVertical: 11,
        overflow: "hidden",
    },
    rowSeparator: { position: "absolute", top: 0, left: 60, right: 0, height: StyleSheet.hairlineWidth },
    catIcon: { width: 34, height: 34, borderRadius: 9, alignItems: "center", justifyContent: "center" },
    costName: { ...typography.body, fontWeight: "500" },
    costWho: { ...typography.footnote, marginTop: 2 },
    right: { alignItems: "flex-end", maxWidth: 140 },
    costAmount: { ...typography.body, fontWeight: "600", fontVariant: ["tabular-nums"] },
    costLine: { ...typography.footnote, marginTop: 2, fontVariant: ["tabular-nums"] },

});