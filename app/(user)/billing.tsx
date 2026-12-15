// app/(user)/billing.tsx
//
// Bills list in the same iOS grouped-list style as Costs and Income:
//   a summary card (about $X a month), then "Coming up" (soonest first) and "Ended" groups.
import { GlassView } from "../../src/components/Glass";
import React, { useEffect, useMemo, useRef, useState } from "react";
import Toast from "react-native-toast-message";
import { loadErrorDetail } from "../../src/lib/loadError";
import { ActivityIndicator, Animated, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Swipeable } from "react-native-gesture-handler";
import { useIsFocused } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Reanimated, { Easing as REasing, FadeIn } from "react-native-reanimated";

import { useAuth } from "../../src/context/AuthContext";
import { useTheme } from "../../src/context/ThemeContext";
import { typography } from "../../src/theme/typography";
import { accentColor } from "../../src/theme/accent";
import { useScrollToTop } from "../../src/hooks/useScrollToTop";
import { usePullRefresh } from "../../src/hooks/usePullRefresh";
import { useRemountOnThemeRefocus } from "../../src/hooks/useRemountOnThemeRefocus";

import type { BillingRow } from "../../src/modules/billing/api";
import { useInfiniteBillings } from "../../src/modules/billing/hooks/useBillingApi";
import AddBillingModal from "@/src/modules/billing/AddBillingModal";
import EditBillingModal from "@/src/modules/billing/EditBillingModal";
import { useQueryClient } from "@tanstack/react-query";
import { LargeTitleHeader, headerHeightEstimate, useSafeTop, useSafeBottom, useHeaderFold } from "@/src/components/LargeTitleHeader";
import { APPEAR_AFTER_SHEET, RemovableRow, useAppearingIds } from "@/src/components/RemovableRow";
import { StatusPill } from "@/src/components/StatusPill";
import { neighbours, removeFromInfinite } from "@/src/lib/removeFromInfinite";
import DeleteBillingModal from "@/src/modules/billing/DeleteBillingModal";

// Bills are few, so load them all at once; the groups and the week / month / year totals need the whole set.
const PAGE_SIZE = 50;

function money(n: number) {
    if (!Number.isFinite(n)) return "$0.00";
    return `$${n.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// Same category colours and icons as the cost list and the dashboard bills card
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
const CAT_COLORS: Record<string, string> = {
    groceries: SYS.green,
    rent: SYS.red,
    utilities: SYS.cyan,
    transport: SYS.orange,
    private_transport: SYS.brown,
    eating_out: SYS.teal,
    shopping: SYS.yellow,
    health: SYS.pink,
    entertainment: SYS.purple,
    education: SYS.mint,
    subscriptions: SYS.indigo,
    personal_care: "#FF6482",
    insurance: SYS.blue,
    travel: "#8E6FF7",
};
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
function catColor(cat?: string | null) {
    return (cat && CAT_COLORS[cat.toLowerCase()]) || SYS.gray;
}
function catIcon(cat?: string | null): keyof typeof Ionicons.glyphMap {
    if (!cat) return "calendar-outline"; // older server: no category sent
    return CAT_ICONS[cat.toLowerCase()] ?? "pricetag-outline";
}

const FREQ_LABEL: Record<string, string> = { weekly: "Weekly", monthly: "Monthly", yearly: "Yearly" };
/** The summary card's pages: the bills actually due this week (Mon to Sun), this calendar month
 *  and this calendar year. Opens on this month. */
type SummaryPage = { key: "week" | "month" | "year"; label: string };
const SUMMARY_PAGES: SummaryPage[] = [
    { key: "week", label: "Bills this week" },
    { key: "month", label: "Bills this month" },
    { key: "year", label: "Bills this year" },
];
const SUMMARY_START = 1;

function periodBounds(key: SummaryPage["key"], now = new Date()): [Date, Date] {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (key === "week") {
        const start = new Date(d);
        start.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // back to Monday
        const end = new Date(start);
        end.setDate(start.getDate() + 6);
        return [start, end];
    }
    if (key === "month") return [new Date(d.getFullYear(), d.getMonth(), 1), new Date(d.getFullYear(), d.getMonth() + 1, 0)];
    return [new Date(d.getFullYear(), 0, 1), new Date(d.getFullYear(), 11, 31)];
}

/** The day a monthly or yearly bill lands on in a given month: its start day, or the month's last
 *  day when that month is shorter (a bill on the 31st falls on 30 Apr and 28 Feb). */
function dayIn(year: number, month: number, day: number) {
    return new Date(year, month, Math.min(day, new Date(year, month + 1, 0).getDate()));
}

/** How many times a bill falls due between two days (inclusive). Counts from its start date,
 *  stops at its end date, and for a bill that's switched off, at the last time it ran. */
function dueCount(b: BillingRow, from: Date, to: Date) {
    const start = startOfDay(new Date(b.startDate));
    let last = to;
    if (b.endDate) last = new Date(Math.min(+last, +startOfDay(new Date(b.endDate))));
    if (!b.isActive) {
        if (!b.lastRunAt) return 0;
        last = new Date(Math.min(+last, +startOfDay(new Date(b.lastRunAt))));
    }
    const first = new Date(Math.max(+from, +start));
    if (+first > +last) return 0;

    let n = 0;
    if (b.frequency === "weekly") {
        // first due date on or after `first`, then every 7 days
        const gap = Math.round((+first - +start) / 86400000);
        const d = new Date(start);
        d.setDate(start.getDate() + Math.ceil(gap / 7) * 7);
        for (; +d <= +last; d.setDate(d.getDate() + 7)) n++;
        return n;
    }
    if (b.frequency === "yearly") {
        for (let y = first.getFullYear(); y <= last.getFullYear(); y++) {
            const d = dayIn(y, start.getMonth(), start.getDate());
            if (+d >= +first && +d <= +last) n++;
        }
        return n;
    }
    // monthly
    for (let y = first.getFullYear(), m = first.getMonth(); y < last.getFullYear() || (y === last.getFullYear() && m <= last.getMonth()); m === 11 ? (y++, (m = 0)) : m++) {
        const d = dayIn(y, m, start.getDate());
        if (+d >= +first && +d <= +last) n++;
    }
    return n;
}

function startOfDay(d: Date) {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
}
function daysUntil(iso: string) {
    return Math.round((startOfDay(new Date(iso)).getTime() - startOfDay(new Date()).getTime()) / 86400000);
}
function shortDate(iso: string) {
    const d = new Date(iso);
    const sameYear = d.getFullYear() === new Date().getFullYear();
    return d.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
}
/** "due today", "due tomorrow", "due in 3 days", "due Mon 5 Jan", "overdue". */
function dueText(iso: string) {
    const n = daysUntil(iso);
    if (n < 0) return "overdue";
    if (n === 0) return "due today";
    if (n === 1) return "due tomorrow";
    if (n <= 6) return `due in ${n} days`;
    return `due ${shortDate(iso)}`;
}
/** A bill has ended when it's switched off, or its end date has passed. */
function hasEnded(b: BillingRow) {
    return !b.isActive || (!!b.endDate && new Date(b.endDate).getTime() < startOfDay(new Date()).getTime());
}

/** Your part of a bill, when the server sends who shares it. */
function yourShare(b: BillingRow, me?: string) {
    if (!b.sharedBy || !me) return null;
    const ids = b.sharedBy.map(String);
    if (!ids.includes(String(me))) return 0;
    return b.amount / Math.max(1, ids.length);
}

/** The bills actually due this week, this month and this year: swipe sideways between them (it
 *  opens on this month), with dots underneath to show there's more. The next bill stays put below. */
function BillsSummary({ rows, me, isDark }: { rows: BillingRow[]; me?: string; isDark: boolean }) {
    const active = rows.filter((b) => !hasEnded(b));
    const shares = rows.map((b) => yourShare(b, me));
    const knowShare = shares.length > 0 && shares.every((x) => x !== null);
    const next = [...active].sort((a, b) => +new Date(a.nextRunAt) - +new Date(b.nextRunAt))[0];

    const pages = SUMMARY_PAGES.map((p) => {
        const [from, to] = periodBounds(p.key);
        let total = 0, mine = 0, bills = 0, charges = 0;
        rows.forEach((b, i) => {
            const n = dueCount(b, from, to);
            if (!n) return;
            bills++;
            charges += n;
            total += n * b.amount;
            mine += n * (shares[i] ?? 0);
        });
        const what = bills === 0 ? "Nothing due" : bills === 1 ? "1 bill" : `${bills} bills`;
        return { ...p, total, mine, line: charges > bills ? `${what}, ${charges} payments` : what };
    });

    const text = isDark ? "#FFFFFF" : "#000000";
    const muted = isDark ? "rgba(235,235,245,0.6)" : "rgba(60,60,67,0.6)";
    const sep = isDark ? "rgba(84,84,88,0.6)" : "rgba(60,60,67,0.18)";
    const dotOff = isDark ? "rgba(235,235,245,0.25)" : "rgba(60,60,67,0.22)";

    const [width, setWidth] = useState(0);
    const [page, setPage] = useState(SUMMARY_START);
    const pager = useRef<ScrollView>(null);
    const goTo = (i: number) => {
        pager.current?.scrollTo({ x: i * width, animated: true });
        setPage(i);
    };

    return (
        <View style={[styles.summary, { backgroundColor: isDark ? "#1C1C1E" : "#FFFFFF" }]}>
            <View onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}>
                {width > 0 ? (
                    <ScrollView
                        ref={pager}
                        horizontal
                        pagingEnabled
                        showsHorizontalScrollIndicator={false}
                        contentOffset={{ x: width * SUMMARY_START, y: 0 }}
                        onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
                        accessibilityRole="adjustable"
                        accessibilityLabel={`${pages[page].label}, ${money(pages[page].total)}`}
                        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
                        onAccessibilityAction={(e) =>
                            goTo(Math.max(0, Math.min(pages.length - 1, page + (e.nativeEvent.actionName === "increment" ? 1 : -1))))
                        }
                    >
                        {pages.map((p) => (
                            <View key={p.key} style={{ width }}>
                                <Text style={[typography.footnote, { color: muted }]}>{p.label}</Text>
                                <Text style={[styles.summaryAmount, { color: text }]} numberOfLines={1} adjustsFontSizeToFit>
                                    {money(p.total)}
                                </Text>
                                <Text style={[typography.footnote, { color: muted, marginTop: 2 }]} numberOfLines={1}>
                                    {p.line}
                                    {knowShare && p.total > 0 ? ` · your share ${money(p.mine)}` : ""}
                                </Text>
                            </View>
                        ))}
                    </ScrollView>
                ) : (
                    // Same height as a page while the card measures itself
                    <View style={{ height: 18 + 2 + 34 + 2 + 18 }} />
                )}
            </View>

            {/* Dots: which one you're on, and that the card swipes. Tapping one goes there. */}
            <View style={styles.summaryDots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                {pages.map((p, i) => (
                    <Pressable key={p.key} hitSlop={8} onPress={() => goTo(i)}>
                        <View style={[styles.summaryDot, { backgroundColor: i === page ? text : dotOff }]} />
                    </Pressable>
                ))}
            </View>

            {next ? (
                <>
                    <View style={[styles.summarySep, { backgroundColor: sep }]} />
                    <View style={styles.summaryNext}>
                        <Ionicons name="time-outline" size={15} color={muted} />
                        <Text style={[typography.footnote, { color: muted, flex: 1 }]} numberOfLines={1}>
                            Next: <Text style={{ color: text, fontWeight: "600" }}>{next.name}</Text> {money(next.amount)}, {dueText(next.nextRunAt)}
                        </Text>
                    </View>
                </>
            ) : null}
        </View>
    );
}

/** Drawn empty state, same style as the cost and income lists. */
function BillsEmptyState({ isDark, onAdd }: { isDark: boolean; onAdd: () => void }) {
    const accent = accentColor(isDark);
    const card = isDark ? "#1C1C1E" : "#FFFFFF";
    const bar = isDark ? "rgba(255,255,255,0.10)" : "rgba(60,60,67,0.10)";
    const barSoft = isDark ? "rgba(255,255,255,0.06)" : "rgba(60,60,67,0.06)";
    const text = isDark ? "#FFFFFF" : "#000000";
    const muted = isDark ? "rgba(235,235,245,0.6)" : "rgba(60,60,67,0.6)";
    const ghostRows = [
        { tint: SYS.red, name: 96, sub: 70, amt: 44 },
        { tint: SYS.indigo, name: 80, sub: 88, amt: 36 },
        { tint: SYS.cyan, name: 112, sub: 56, amt: 48 },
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
                    <Ionicons name="repeat" size={26} color="#FFFFFF" />
                </View>
            </View>
            <Text style={[typography.title3, { color: text, fontWeight: "600", textAlign: "center" }]}>No bills yet</Text>
            <Text style={[typography.subheadline, { color: muted, textAlign: "center", marginTop: 6, maxWidth: 280 }]}>
                Add rent, power or subscriptions once, and they'll repeat on their own.
            </Text>
            <Pressable
                onPress={onAdd}
                style={({ pressed }) => [styles.emptyBtn, { backgroundColor: accent + (isDark ? "33" : "22"), opacity: pressed ? 0.7 : 1 }]}
            >
                <Ionicons name="add-circle" size={18} color={accent} />
                <Text style={[typography.subheadlineEmphasized, { color: accent }]}>Add bill</Text>
            </Pressable>
        </Reanimated.View>
    );
}

function BillCard({
    item,
    isDark,
    me,
    heading,
    isFirst,
    isLast,
    onPress,
    onDelete,
    onSwipeStart,
    onSwipeOpen,
    onSwipeClose,
}: {
    item: BillingRow;
    isDark: boolean;
    me?: string;
    heading: string | null;
    isFirst: boolean;
    isLast: boolean;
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
            secondary: isDark ? "rgba(235,235,245,0.78)" : "rgba(60,60,67,0.82)",
            accent: accentColor(isDark),
            danger: isDark ? "#FF6961" : "#D70015",
        }),
        [isDark]
    );

    const ended = hasEnded(item);
    const cc = catColor(item.category);
    const freq = FREQ_LABEL[item.frequency] ?? item.frequency;
    const days = daysUntil(item.nextRunAt);
    const soon = !ended && days <= 3;
    const status = ended
        ? item.endDate && new Date(item.endDate).getTime() < Date.now()
            ? `ended ${shortDate(item.endDate)}`
            : "paused"
        : dueText(item.nextRunAt);
    const share = yourShare(item, me);
    const shareLine = share === null ? null : share > 0 ? `your share ${money(share)}` : "not your share";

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
                        hitSlop={10}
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
                        styles.billRow,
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

                    <View style={[styles.catIcon, { backgroundColor: cc + (isDark ? "33" : "22"), opacity: ended ? 0.55 : 1 }]}>
                        <Ionicons name={catIcon(item.category)} size={18} color={cc} />
                    </View>

                    <View style={styles.mid}>
                        <Text style={[styles.billName, { color: ended ? T.muted : T.text }]} numberOfLines={1}>
                            {item.name}
                        </Text>
                        <Text style={[styles.billSub, { color: T.muted }]} numberOfLines={1}>
                            {freq} ·{" "}
                            <Text style={soon ? { color: days < 0 ? T.danger : T.accent, fontWeight: "600" } : null}>{status}</Text>
                        </Text>
                    </View>

                    <View style={styles.right}>
                        <Text style={[styles.billAmount, { color: ended ? T.muted : T.text }]}>{money(item.amount)}</Text>
                        {shareLine ? (
                            <Text style={[styles.billLine, { color: share ? T.secondary : T.muted }]} numberOfLines={1}>
                                {shareLine}
                            </Text>
                        ) : null}
                    </View>
                </Pressable>
            </Swipeable>
        </View>
    );
}

export default function BillingScreen() {
    const listRef = useScrollToTop<FlatList>("/billing");
    const remountKey = useRemountOnThemeRefocus();
    const isFocused = useIsFocused();

    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const { refreshUser, user } = useAuth();
    const me = (user as any)?._id as string | undefined;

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

    const spinner = isDark ? "rgba(255,255,255,0.92)" : "rgba(15,23,42,0.85)";
    const androidBg = isDark ? "rgba(10,10,10,0.90)" : "rgba(255,255,255,0.95)";

    const [addOpen, setAddOpen] = useState(false);
    const [editingBillingId, setEditingBillingId] = useState<string | null>(null);
    const [deleting, setDeleting] = useState<{ id: string; name: string } | null>(null);
    // A deleted row folds away first; once it has, it's dropped from the list
    const [removingId, setRemovingId] = useState<string | null>(null);
    // Name of what's being deleted while the server confirms, for the "Deleting …" pill
    // Set once you've dragged the list (see onScroll)
    const [deletingName, setDeletingName] = useState<string | null>(null);
    // The row being deleted: dimmed and locked (no tap to edit, no swipe) until the server answers
    const [lockedId, setLockedId] = useState<string | null>(null);
    const queryClient = useQueryClient();
    function finishRemove(id: string) {
        removeFromInfinite(queryClient, "billings-infinite", id);
        setRemovingId(null);
    }

    const swipeRefs = useRef<Record<string, () => void>>({});
    const openSwipe = useRef<{ id: string; close: () => void } | null>(null);
    const shownErrorRef = useRef<string | null>(null);

    function closeOpenSwipe() {
        openSwipe.current?.close?.();
        openSwipe.current = null;
    }
    function closeAllSwipes() {
        Object.values(swipeRefs.current).forEach((close) => close());
        swipeRefs.current = {};
    }
    // Leaving this tab shouldn't leave a row stuck swiped open when you come back.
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
        setEditingBillingId(id);
    }
    function openDelete(id: string, name: string) {
        // Keep the row open so it's clear which bill the confirmation is about.
        setDeleting({ id, name });
    }

    const q = useInfiniteBillings({ limit: PAGE_SIZE } as any);

    useEffect(() => {
        const rawError = q.error as any;
        const message = loadErrorDetail(rawError);
        if (!message) {
            shownErrorRef.current = null;
            return;
        }
        if (shownErrorRef.current === message) return;
        shownErrorRef.current = message;
        Toast.show({ type: "error", text1: "Couldn't load your bills", text2: message, position: "top", visibilityTime: 5000 /* goes away by itself; tap or swipe up to close sooner */, onPress: () => Toast.hide() });
    }, [q.error]);

    const all: BillingRow[] = useMemo(() => {
        const pages = q.data?.pages ?? [];
        const map = new Map<string, BillingRow>();
        for (const r of pages.flatMap((p: any) => p.data ?? [])) map.set(String(r._id), r);
        return Array.from(map.values());
    }, [q.data]);

    // Running bills soonest first, then ended ones (most recently changed first)
    const rows = useMemo(() => {
        const running = all.filter((b) => !hasEnded(b)).sort((a, b) => +new Date(a.nextRunAt) - +new Date(b.nextRunAt));
        const ended = all.filter(hasEnded).sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt));
        return [...running, ...ended];
    }, [all]);

    const isInitialLoading = q.isLoading && rows.length === 0;
    // New rows (just added) open up and push the rest down, instead of popping in
    const appearing = useAppearingIds(
        rows.map((r: any) => String(r._id)),
        { ready: !q.isLoading && !(q as any).isPlaceholderData, resetKey: "", moreToLoad: !!q.hasNextPage }
    );

    // The spinner shows only while you pull to refresh. Background refreshes update quietly; showing
    // the spinner for them could leave the list pushed down under the header on iOS.
    // usePullRefresh also slides the list back if iOS leaves it short of the top (a gap under the header)
    // The subtitle folds up while you scroll down, with a small bounce
    const fold = useHeaderFold();
    const { pulling, onRefresh, onScroll, onDragStart, onDragEnd, onRest } = usePullRefresh(listRef, async () => {
        await refreshUser();
        await q.refetch();
    });
    function onEndReached() {
        if (q.hasNextPage && !q.isFetchingNextPage) q.fetchNextPage();
    }
    function ListFooter() {
        if (q.isFetchingNextPage) {
            return (
                <View style={{ paddingTop: 12, paddingBottom: bottomSpace }}>
                    <ActivityIndicator color={spinner} />
                </View>
            );
        }
        return <View style={{ height: 10 }} />;
    }

    return (
        <>
            <View key={remountKey} style={[styles.screen, isDark && { backgroundColor: "#0a0a0a" }]}>
                <LargeTitleHeader
                    title="Bills"
                    subtitle={(user as any)?.house ? "Repeating bills for your house" : "Your repeating bills"}
                    isDark={isDark}
                    onHeight={setHeaderHeight}
                    compact={fold.compact}
                    actions={[
                        { icon: "add", label: "Add bill", primary: true, onPress: () => setAddOpen(true) },
                    ]}
                />

                {deletingName !== null ? (
                    <StatusPill text={deletingName ? `Deleting ${deletingName}…` : "Deleting…"} isDark={isDark} top={topInset} />
                ) : null}

                {isInitialLoading ? (
                    <View style={{ flex: 1, paddingTop: topInset, paddingBottom: bottomSpace }}>
                        <View style={styles.center}>
                            <ActivityIndicator color={spinner} />
                            <Text style={[typography.footnote, { marginTop: 10, opacity: 0.7, color: isDark ? "rgba(255,255,255,0.92)" : "#0F172A" }]}>
                                Loading bills...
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
                        extraData={`${removingId}|${lockedId}`}
                        keyExtractor={(item) => item._id}
                        showsVerticalScrollIndicator={false}
                        contentContainerStyle={{ paddingTop: topInset, paddingBottom: bottomSpace, flexGrow: 1 }}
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
                        ListHeaderComponent={rows.length ? <BillsSummary rows={rows} me={me} isDark={isDark} /> : null}
                        renderItem={({ item, index }) => {
                            const group = hasEnded(item) ? "ended" : "running";
                            const [prev, next] = neighbours(rows, index, removingId);
                            const isFirst = !prev || (hasEnded(prev) ? "ended" : "running") !== group;
                            const isLast = !next || (hasEnded(next) ? "ended" : "running") !== group;
                            return (
                                <RemovableRow removing={item._id === removingId} onRemoved={() => finishRemove(item._id)} locked={item._id === lockedId || item._id === removingId} appearing={appearing.has(String(item._id))} appearDelay={APPEAR_AFTER_SHEET}>
                                <BillCard
                                    item={item}
                                    isDark={isDark}
                                    me={me}
                                    heading={isFirst ? (group === "running" ? "Coming up" : "Ended") : null}
                                    isFirst={isFirst}
                                    isLast={isLast}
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
                        ListEmptyComponent={q.isFetching || q.isError ? null : <BillsEmptyState isDark={isDark} onAdd={() => setAddOpen(true)} />}
                        ListFooterComponent={<ListFooter />}
                    />
                )}

                <AddBillingModal open={addOpen} onClose={() => setAddOpen(false)} />
                <EditBillingModal open={!!editingBillingId} billingId={editingBillingId} onClose={() => setEditingBillingId(null)} />
                <DeleteBillingModal
                    open={!!deleting}
                    billingId={deleting?.id ?? null}
                    billingName={deleting?.name ?? ""}
                    onClose={() => setDeleting(null)}
                    onDeleting={() => {
                        setDeletingName(deleting?.name || "");
                        setLockedId(deleting?.id ?? null);
                    }}
                    onDeleted={() => {
                        setDeletingName(null);
                        setLockedId(null);
                        if (deleting) setRemovingId(deleting.id);
                    }}
                    onFailed={() => {
                        setDeletingName(null);
                        setLockedId(null);
                    }}
                />
            </View>
        </>
    );
}

const styles = StyleSheet.create({
    screen: { flex: 1, paddingHorizontal: 14 },
    center: { flex: 1, justifyContent: "center", alignItems: "center" },

    // ---- summary card ----
    summary: { borderRadius: 14, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12, marginBottom: 18 },
    summaryAmount: { ...typography.title1, fontWeight: "700", fontVariant: ["tabular-nums"], marginTop: 2 },
    summarySep: { height: StyleSheet.hairlineWidth, marginTop: 10, marginRight: -16 },
    summaryDots: { flexDirection: "row", justifyContent: "center", gap: 7, marginTop: 10 },
    summaryDot: { width: 6, height: 6, borderRadius: 3 },
    summaryNext: { flexDirection: "row", alignItems: "center", gap: 6, paddingTop: 10 },

    // ---- swipe ----
    swipeActionsWrap: { width: 76, justifyContent: "center", alignItems: "center" },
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

    // ---- bill rows (grouped, iOS list style, like the cost list) ----
    dayHeading: { ...typography.footnoteEmphasized, paddingHorizontal: 6, paddingTop: 6, paddingBottom: 7 },
    groupGap: { marginBottom: 16 },
    billRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 11, overflow: "hidden" },
    rowSeparator: { position: "absolute", top: 0, left: 60, right: 0, height: StyleSheet.hairlineWidth },
    catIcon: { width: 34, height: 34, borderRadius: 9, alignItems: "center", justifyContent: "center" },
    mid: { flex: 1, minWidth: 0 },
    billName: { ...typography.body, fontWeight: "500" },
    billSub: { ...typography.footnote, marginTop: 2 },
    right: { alignItems: "flex-end", maxWidth: 140 },
    billAmount: { ...typography.body, fontWeight: "600", fontVariant: ["tabular-nums"] },
    billLine: { ...typography.footnote, marginTop: 2, fontVariant: ["tabular-nums"] },
});
