// Bills for the month, iOS style:
//   [ Left to pay in December  $2,897.99  ·  $45.00 paid of $2,942.99  ·  progress ]
//   [ next 3 upcoming bills (icon, name, date / "in 2 days", amount)  ·  Show all N ]
//   [ Paid ›  (expands)  ·  After bills  (income − costs − bills still to come) ]
import React, { memo, useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet, Pressable } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { Ionicons } from "@/src/components/Icon";
import { useTheme } from "../../../../context/ThemeContext";
import { typography } from "../../../../theme/typography";
import { accentColor } from "../../../../theme/accent";
import type { BillingSavingsPlanner, BillOccurrence } from "../../api";
import { Expandable } from "../../../cost/AddCostModal";
import { RollingText, useRollDirection } from "../../../../components/RollingText";
import { MOVE_MS } from "./motion";

/** Chevron that turns with the same 280ms ease in-out as the list it opens. */
function Chevron({ open, closedDeg, color }: { open: boolean; closedDeg: number; color: string }) {
    const p = useSharedValue(open ? 1 : 0);
    useEffect(() => {
        p.value = withTiming(open ? 1 : 0, { duration: 280, easing: Easing.inOut(Easing.ease) });
    }, [open, p]);
    const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${closedDeg + (180 - closedDeg) * p.value}deg` }] }));
    return (
        <Animated.View style={style}>
            <Ionicons name="chevron-down" size={16} color={color} />
        </Animated.View>
    );
}

type Props = { data?: BillingSavingsPlanner };
type MonthKind = "past" | "current" | "future";

const PREVIEW_COUNT = 3;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// Same icons as the cost list, so a bill looks like the cost it becomes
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
const catIcon = (cat: string) => CAT_ICONS[String(cat ?? "").toLowerCase()] ?? "pricetag-outline";

function money(n: number) {
    const v = Number.isFinite(n) ? n : 0;
    return `$${v.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function parseYmd(ymd: string) {
    const [y, m, d] = String(ymd ?? "").slice(0, 10).split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
}

function monthKind(month: string): MonthKind {
    const t = new Date();
    const current = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`;
    return month < current ? "past" : month > current ? "future" : "current";
}

function monthName(month: string) {
    const m = Number(String(month).split("-")[1]);
    return MONTHS_LONG[(m || 1) - 1];
}

const capitalise = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** "Mon 14 Dec · in 2 days" for bills due within a week, otherwise "Tue 15 Dec · Monthly". */
function billSubtitle(b: BillOccurrence, upcoming: boolean) {
    const d = parseYmd(b.date);
    const label = `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
    if (upcoming) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const days = Math.round((d.getTime() - today.getTime()) / 86_400_000);
        if (days === 0) return `${label} · today`;
        if (days === 1) return `${label} · tomorrow`;
        if (days > 1 && days <= 7) return `${label} · in ${days} days`;
    }
    return b.frequency ? `${label} · ${capitalise(b.frequency)}` : label;
}

export const BillingSavingsPlannerCard = memo(function BillingSavingsPlannerCard({ data }: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const accent = accentColor(isDark);

    const T = useMemo(
        () => ({
            card: isDark ? "#1C1C1E" : "#FFFFFF",
            text: isDark ? "#FFFFFF" : "#000000",
            muted: isDark ? "rgba(235,235,245,0.6)" : "rgba(60,60,67,0.6)",
            faint: isDark ? "rgba(235,235,245,0.3)" : "rgba(60,60,67,0.3)",
            sep: isDark ? "rgba(84,84,88,0.6)" : "rgba(60,60,67,0.18)",
            track: isDark ? "rgba(118,118,128,0.3)" : "rgba(118,118,128,0.16)",
            iconBg: isDark ? "rgba(118,118,128,0.24)" : "rgba(118,118,128,0.12)",
            iconFg: isDark ? "rgba(235,235,245,0.8)" : "rgba(60,60,67,0.75)",
            red: isDark ? "#FF453A" : "#D70015",
            green: isDark ? "#30D158" : "#248A3D",
            pressed: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)",
        }),
        [isDark]
    );

    const [showAllUpcoming, setShowAllUpcoming] = useState(false);
    const [showPaid, setShowPaid] = useState(false);

    const upcoming = useMemo(
        () => [...(data?.bills?.upcoming ?? [])].sort((a, b) => a.date.localeCompare(b.date)),
        [data?.bills?.upcoming]
    );
    const paid = useMemo(
        () => [...(data?.bills?.ran ?? [])].sort((a, b) => b.date.localeCompare(a.date)),
        [data?.bills?.ran]
    );

    // The main amount rolls to its new value when you change the dates, like the summary card's. Changing
    // months often slides this card up or down the page, so the old amount stays until the card has
    // settled and only then rolls; rolling during the slide can't be seen.
    const newValue = data ? (monthKind(data.month) === "past" ? data.totals.ran : data.totals.upcoming) : null;
    const [settledValue, setSettledValue] = useState(newValue);
    useEffect(() => {
        if (newValue === null || newValue === settledValue) return;
        const t = setTimeout(() => setSettledValue(newValue), settledValue === null ? 0 : MOVE_MS);
        return () => clearTimeout(t);
    }, [newValue, settledValue]);
    const shownValue = settledValue ?? newValue ?? 0;
    const heroDir = useRollDirection(shownValue);

    if (!data) return null;

    const kind = monthKind(data.month);
    const month = monthName(data.month);
    const { totals, budget } = data;
    const progress = totals.total > 0 ? Math.min(1, Math.max(0, totals.ran / totals.total)) : 0;
    const noBills = upcoming.length === 0 && paid.length === 0;

    // Hero: what's left for this or a future month; what was paid for a past month
    const heroLabel =
        kind === "past" ? `Paid in ${month}` : kind === "future" ? `Due in ${month}` : `Left to pay in ${month}`;
    const heroSub =
        kind === "future"
            ? `${upcoming.length} ${upcoming.length === 1 ? "bill" : "bills"}`
            : `${money(totals.ran)} paid of ${money(totals.total)}`;

    const firstUpcoming = upcoming.slice(0, PREVIEW_COUNT);
    const moreUpcoming = upcoming.slice(PREVIEW_COUNT);
    const hiddenCount = upcoming.length - PREVIEW_COUNT;


    const buffer = budget.bufferAfterUpcoming;

    return (
        <View style={{ gap: 10 }}>
            {/* Summary + upcoming */}
            <View style={[styles.card, { backgroundColor: T.card }]}>
                <View style={styles.hero}>
                    <Text style={[typography.footnote, { color: T.muted }]}>{heroLabel}</Text>
                    <View style={styles.heroValueGap}>
                        <RollingText text={money(shownValue)} height={34} dir={heroDir} style={[styles.heroValue, { color: T.text }]} />
                    </View>
                    {!noBills ? <Text style={[typography.footnote, { color: T.muted }]}>{heroSub}</Text> : null}
                    {!noBills && kind !== "future" ? (
                        <View style={[styles.track, { backgroundColor: T.track }]}>
                            <View style={[styles.fill, { width: `${progress * 100}%`, backgroundColor: accent }]} />
                        </View>
                    ) : null}
                </View>

                {noBills ? (
                    <Text style={[typography.subheadline, styles.empty, { color: T.muted }]}>
                        No bills this month. Recurring bills you add show up here.
                    </Text>
                ) : upcoming.length === 0 ? (
                    <>
                        <View style={[styles.sep, { backgroundColor: T.sep }]} />
                        <View style={styles.allPaid}>
                            <Ionicons name="checkmark-circle" size={20} color={T.green} />
                            <Text style={[typography.subheadline, { color: T.text }]}>All bills paid for {month}</Text>
                        </View>
                    </>
                ) : (
                    <>
                        <View style={[styles.sep, { backgroundColor: T.sep }]} />
                        {firstUpcoming.map((b, i) => (
                            <BillRow key={`${b.name}-${b.date}-${i}`} b={b} upcoming T={T} first={i === 0} />
                        ))}
                        {moreUpcoming.length > 0 ? (
                            <Expandable open={showAllUpcoming}>
                                {moreUpcoming.map((b, i) => (
                                    <BillRow key={`${b.name}-${b.date}-${i}`} b={b} upcoming T={T} first={false} />
                                ))}
                            </Expandable>
                        ) : null}
                        {hiddenCount > 0 ? (
                            <>
                            <View style={[styles.insetSep, { backgroundColor: T.sep }]} />
                            <Pressable
                                onPress={() => setShowAllUpcoming((v) => !v)}
                                style={({ pressed }) => [styles.moreRow, pressed && { backgroundColor: T.pressed }]}
                                accessibilityRole="button"
                            >
                                <Text style={[typography.subheadline, { color: accent, flex: 1 }]}>
                                    {showAllUpcoming ? "Show less" : `Show all ${upcoming.length} upcoming`}
                                </Text>
                                <Chevron open={showAllUpcoming} closedDeg={0} color={T.faint} />
                            </Pressable>
                            </>
                        ) : null}
                    </>
                )}
            </View>

            {/* Paid + after bills */}
            {paid.length > 0 || kind !== "future" ? (
                <View style={[styles.card, styles.listCard, { backgroundColor: T.card }]}>
                    {paid.length > 0 ? (
                        <>
                            <Pressable
                                onPress={() => setShowPaid((v) => !v)}
                                style={({ pressed }) => [styles.plainRow, pressed && { backgroundColor: T.pressed }]}
                                accessibilityRole="button"
                                accessibilityState={{ expanded: showPaid }}
                            >
                                <Text style={[typography.body, { color: T.text, flex: 1 }]}>Paid</Text>
                                <Text style={[typography.subheadline, { color: T.muted }]}>
                                    {paid.length} {paid.length === 1 ? "bill" : "bills"} · {money(totals.ran)}
                                </Text>
                                <Chevron open={showPaid} closedDeg={-90} color={T.faint} />
                            </Pressable>
                            <Expandable open={showPaid}>
                                {paid.map((b, i) => (
                                    <BillRow key={`${b.name}-${b.date}-${i}`} b={b} upcoming={false} T={T} first={false} />
                                ))}
                            </Expandable>
                        </>
                    ) : null}

                    {kind !== "future" ? (
                        <>
                            {paid.length > 0 ? <View style={[styles.sep, { backgroundColor: T.sep }]} /> : null}
                            <View style={styles.plainRow}>
                                <View style={{ flex: 1 }}>
                                    <Text style={[typography.body, { color: T.text }]}>After bills</Text>
                                    <Text style={[typography.caption1, { color: T.muted }]}>
                                        {kind === "past"
                                            ? `${month}'s pay, minus spending and bills`
                                            : "This month's pay (including pay still to come), minus spending and bills left"}
                                    </Text>
                                </View>
                                <Text style={[typography.bodyEmphasized, styles.num, { color: buffer < 0 ? T.red : T.green }]}>
                                    {buffer < 0 ? "−" : "+"}
                                    {money(Math.abs(buffer))}
                                </Text>
                            </View>
                        </>
                    ) : null}
                </View>
            ) : null}
        </View>
    );
});

function BillRow({
    b,
    upcoming,
    T,
    first,
}: {
    b: BillOccurrence;
    upcoming: boolean;
    T: Record<string, string>;
    first: boolean;
}) {
    return (
        <View>
            {!first ? <View style={[styles.insetSep, { backgroundColor: T.sep }]} /> : null}
            <View style={styles.billRow}>
                <View style={[styles.icon, { backgroundColor: T.iconBg }]}>
                    <Ionicons name={catIcon(b.category)} size={17} color={T.iconFg} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[typography.body, { color: upcoming ? T.text : T.muted }]} numberOfLines={1}>
                        {b.name}
                    </Text>
                    <Text style={[typography.footnote, { color: T.muted }]} numberOfLines={1}>
                        {billSubtitle(b, upcoming)}
                    </Text>
                </View>
                <Text style={[typography.body, styles.num, { color: upcoming ? T.text : T.muted }]}>{money(b.amount)}</Text>
            </View>
        </View>
    );
}

const ICON = 30;

const styles = StyleSheet.create({
    card: { borderRadius: 16, paddingHorizontal: 16, overflow: "hidden" },
    listCard: { paddingVertical: 2 },

    hero: { paddingTop: 14, paddingBottom: 14 },
    heroValue: { fontSize: 28, lineHeight: 34, fontWeight: "700", fontVariant: ["tabular-nums"] },
    heroValueGap: { marginTop: 1 },
    track: { height: 6, borderRadius: 3, marginTop: 10, overflow: "hidden" },
    fill: { height: "100%", borderRadius: 3 },

    sep: { height: StyleSheet.hairlineWidth },
    insetSep: { height: StyleSheet.hairlineWidth, marginLeft: ICON + 12 },

    billRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
    icon: { width: ICON, height: ICON, borderRadius: 8, alignItems: "center", justifyContent: "center" },
    num: { fontVariant: ["tabular-nums"] },

    moreRow: { flexDirection: "row", alignItems: "center", paddingVertical: 12, paddingLeft: ICON + 28, paddingRight: 16, marginHorizontal: -16 },
    plainRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 12, marginHorizontal: -16, paddingHorizontal: 16 },

    allPaid: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 14 },
    empty: { paddingBottom: 16 },
});
