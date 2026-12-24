// Trends: one bar per day, one thing at a time (like Apple Health / Screen Time).
//   [ Spent | Income ]  ·  readout (period total, or the tapped day)  ·  bars with a dashed average line
// Bars are always week-sized (7 fit the card); 2 weeks and a month scroll sideways. Each bar has its
// weekday and date underneath. Bars are calm grey; the tapped day turns orange. Income shows received
// as a solid bar and not received yet (still to come or not confirmed) as a faint outline behind it.
// `renderBelow` adds what goes with the tab under the bars (spending by category, or income by pay).
// Motion (one ease-in-out, see motion.ts): the Spent / Income thumb slides, bars and the average line ease
// to their new heights, the readout and the list underneath fade in, and the card eases to its new height.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { tapSelection } from "@/src/lib/haptics";
import { View, Text, StyleSheet, Pressable, ScrollView, LayoutChangeEvent, ViewStyle, StyleProp } from "react-native";
import Reanimated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { EASE, MOVE_MS, fadeIn, smoothLayout } from "./motion";
import { RollingText, useRollDirection } from "../../../../components/RollingText";
import { useTheme } from "../../../../context/ThemeContext";
import { typography } from "../../../../theme/typography";
import { accentColor } from "../../../../theme/accent";

export type BarPoint = {
    dayKey: string; // YYYY-MM-DD
    dayLabel: string; // unused
    cost: number;
    manual: number;
    estimate: number;
};

export type Metric = "spent" | "income";

const CHART_H = 140;
const STUB_H = 3; // days with nothing still show a sliver, so the period reads as N days
const DAYS_IN_VIEW = 7; // bar size is set by a week; longer periods scroll
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function money(n: number) {
    const v = Number.isFinite(n) ? n : 0;
    return `$${v.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function parseYmd(ymd: string) {
    const [y, m, d] = (ymd || "").split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
}

function todayYmd() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** "Wed 9 Dec" */
function dayTitle(ymd: string) {
    const d = parseYmd(ymd);
    return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** A dashed line made of short segments (RN's dashed borders are unreliable on a single edge). */
function DashedLine({ color, width }: { color: string; width: number }) {
    const count = Math.max(0, Math.floor(width / 7));
    return (
        <View style={styles.dashRow} pointerEvents="none">
            {Array.from({ length: count }).map((_, i) => (
                <View key={i} style={[styles.dash, { backgroundColor: color }]} />
            ))}
        </View>
    );
}

/** A number that eases to its target (from 0 the first time, so bars grow in) */
function useEased(target: number) {
    const v = useSharedValue(0);
    useEffect(() => {
        v.value = withTiming(target, { duration: MOVE_MS, easing: EASE });
    }, [target, v]);
    return v;
}

/** A view whose height eases */
function EasedHeight({ height, style }: { height: number; style: StyleProp<ViewStyle> }) {
    const h = useEased(height);
    const a = useAnimatedStyle(() => ({ height: h.value }));
    return <Reanimated.View style={[style, a]} />;
}

/** A view whose distance from the bottom eases */
function EasedBottom({ bottom, style, children, pointerEvents }: { bottom: number; style: StyleProp<ViewStyle>; children?: React.ReactNode; pointerEvents?: "none" }) {
    const b = useEased(bottom);
    const a = useAnimatedStyle(() => ({ bottom: b.value }));
    return (
        <Reanimated.View pointerEvents={pointerEvents} style={[style, a]}>
            {children}
        </Reanimated.View>
    );
}

/** A view whose distance from the top eases */
function EasedTop({ top, style, children }: { top: number; style: StyleProp<ViewStyle>; children?: React.ReactNode }) {
    const t = useEased(top);
    const a = useAnimatedStyle(() => ({ top: t.value }));
    return (
        <Reanimated.View pointerEvents="none" style={[style, a]}>
            {children}
        </Reanimated.View>
    );
}

const SEG_W = 84;

export function DashboardBarChart({
    data,
    periodWord = "this period",
    renderBelow,
}: {
    data: BarPoint[];
    /** "this week", "these 2 weeks", "this month", "in these dates": for "Spent this week" */
    periodWord?: string;
    renderBelow?: (metric: Metric) => React.ReactNode;
}) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const accent = accentColor(isDark);

    const [metric, setMetric] = useState<Metric>("spent");
    const [selected, setSelected] = useState<number | null>(null);
    const [viewW, setViewW] = useState(0);
    const scrollRef = useRef<ScrollView>(null);

    const T = useMemo(
        () => ({
            card: isDark ? "#1C1C1E" : "#FFFFFF",
            text: isDark ? "#FFFFFF" : "#000000",
            muted: isDark ? "rgba(235,235,245,0.6)" : "rgba(60,60,67,0.6)",
            faint: isDark ? "rgba(235,235,245,0.35)" : "rgba(60,60,67,0.4)",
            // Opaque (same look as the old see-through grey on the card) so the expected outline only shows above the bar
            bar: isDark ? "#5B5B5F" : "#C7C7CC",
            stub: isDark ? "rgba(235,235,245,0.12)" : "rgba(60,60,67,0.10)",
            baseline: isDark ? "rgba(84,84,88,0.55)" : "rgba(60,60,67,0.14)",
            avg: isDark ? "rgba(235,235,245,0.35)" : "rgba(60,60,67,0.35)",
            mark: isDark ? "rgba(255,255,255,0.85)" : "rgba(0,0,0,0.7)",
            segBg: isDark ? "rgba(118,118,128,0.24)" : "rgba(118,118,128,0.12)",
            segThumb: isDark ? "rgba(255,255,255,0.20)" : "#FFFFFF",
            segRing: isDark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.08)",
        }),
        [isDark]
    );

    // The Spent | Income thumb slides between the two
    const thumbX = useSharedValue(0);
    useEffect(() => {
        thumbX.value = withTiming(metric === "spent" ? 0 : SEG_W, { duration: MOVE_MS, easing: EASE });
    }, [metric, thumbX]);
    const thumbStyle = useAnimatedStyle(() => ({ transform: [{ translateX: thumbX.value }] }));

    const n = data.length;
    const slotW = viewW ? viewW / DAYS_IN_VIEW : 0;
    const contentW = slotW * n;
    const barW = Math.max(6, Math.min(26, slotW * 0.6));

    // A new period (or range): clear the tapped day, and in the current period scroll so today is in view
    const periodKey = data.length ? `${data[0].dayKey}:${data.length}` : "";
    useEffect(() => {
        setSelected(null);
        if (!slotW) return;
        const t = data.findIndex((d) => d.dayKey === todayYmd());
        const x = t >= DAYS_IN_VIEW ? (t - (DAYS_IN_VIEW - 1)) * slotW : 0;
        requestAnimationFrame(() => scrollRef.current?.scrollTo({ x, animated: false }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [periodKey, slotW]);

    const values = data.map((d) => (metric === "spent" ? d.cost : d.manual));
    const expected = data.map((d) => (metric === "income" ? d.estimate : 0));
    const total = values.reduce((a, b) => a + b, 0);
    const totalExpected = expected.reduce((a, b) => a + b, 0);
    const avg = n ? total / n : 0;
    const max = Math.max(1, ...values, ...expected);
    const h = (v: number) => (v > 0 ? Math.max(STUB_H + 1, (v / max) * CHART_H) : 0);
    const avgY = (avg / max) * CHART_H;

    // Readout: the tapped day, or the whole period
    const sel = selected !== null ? data[selected] : null;
    const readLabel = sel ? dayTitle(sel.dayKey) : metric === "spent" ? `Spent ${periodWord}` : `Income ${periodWord}`;
    const readValue = sel ? (metric === "spent" ? sel.cost : sel.manual) : total;
    const readExpected = sel ? sel.estimate : totalExpected;
    const readDir = useRollDirection(readValue);
    /** Only show expected income (line, key) when this period has any; otherwise it's just noise. */
    const hasExpected = metric === "income" && totalExpected > 0;

    return (
        <Reanimated.View layout={smoothLayout} style={[styles.card, { backgroundColor: T.card }]}>
            {/* Spent | Income */}
            <View style={[styles.segment, { backgroundColor: T.segBg }]}>
                <Reanimated.View
                    pointerEvents="none"
                    style={[styles.segThumb, { backgroundColor: T.segThumb, borderColor: T.segRing }, thumbStyle]}
                />
                {(["spent", "income"] as Metric[]).map((m) => {
                    const active = metric === m;
                    return (
                        <Pressable
                            key={m}
                            onPress={() => { if (m !== metric) tapSelection(); setMetric(m); }}
                            style={styles.segItem}
                            accessibilityRole="button"
                            accessibilityState={{ selected: active }}
                        >
                            <Text style={[active ? typography.footnoteEmphasized : typography.footnote, { color: T.text }]}>
                                {m === "spent" ? "Spent" : "Income"}
                            </Text>
                        </Pressable>
                    );
                })}
            </View>

            {/* Readout */}
            {/* Readout: the label fades to its new words, the amount rolls (like the summary card's) */}
            <View style={styles.readout}>
                <Reanimated.View key={`${metric}:${periodKey}:${selected ?? "all"}`} entering={fadeIn}>
                    <Text style={[typography.footnote, { color: T.muted }]}>{readLabel}</Text>
                </Reanimated.View>
                <View style={styles.readValueGap}>
                    <RollingText text={money(readValue)} height={28} dir={readDir} style={[styles.readValue, { color: T.text }]} />
                </View>
                {hasExpected ? (
                    <Reanimated.View key={`ex:${metric}:${periodKey}:${selected ?? "all"}`} entering={fadeIn}>
                        <Text style={[typography.footnote, { color: T.muted }]}>{money(readExpected)} not received yet</Text>
                    </Reanimated.View>
                ) : null}
            </View>

            {/* Bars (+ weekday and date under each); scrolls when the period is longer than a week */}
            <View onLayout={(e: LayoutChangeEvent) => setViewW(e.nativeEvent.layout.width)}>
                {slotW > 0 ? (
                    <ScrollView
                        ref={scrollRef}
                        horizontal
                        scrollEnabled={n > DAYS_IN_VIEW}
                        showsHorizontalScrollIndicator={false}
                        decelerationRate="fast"
                        snapToInterval={slotW}
                    >
                        <View style={{ width: contentW }}>
                            <View style={[styles.chart, { borderBottomColor: T.baseline }]}>
                                {/* Average line across the whole period */}
                                {avg > 0 ? (
                                    <EasedBottom pointerEvents="none" bottom={avgY} style={styles.avgWrap}>
                                        <DashedLine color={T.avg} width={contentW} />
                                    </EasedBottom>
                                ) : null}

                                {data.map((d, i) => {
                                    const v = values[i];
                                    const ex = expected[i];
                                    const isSel = selected === i;
                                    return (
                                        <Pressable
                                            key={d.dayKey}
                                            onPress={() => setSelected(isSel ? null : i)}
                                            style={[styles.slot, { width: slotW }]}
                                            accessibilityRole="button"
                                            accessibilityLabel={`${dayTitle(d.dayKey)}, ${money(v)}`}
                                        >
                                            {/* Expected income: faint outline behind the received bar */}
                                            {ex > 0 ? (
                                                <EasedHeight
                                                    height={h(ex)}
                                                    style={[styles.expected, { width: barW, borderColor: isSel ? accent : T.bar }]}
                                                />
                                            ) : null}
                                            <EasedHeight
                                                height={v > 0 ? h(v) : ex > 0 ? 0 : STUB_H}
                                                style={{
                                                    width: barW,
                                                    backgroundColor: v > 0 || isSel ? (isSel ? accent : T.bar) : T.stub,
                                                    borderTopLeftRadius: 5,
                                                    borderTopRightRadius: 5,
                                                    borderBottomLeftRadius: 1,
                                                    borderBottomRightRadius: 1,
                                                }}
                                            />
                                            {/* Received more than expected: the outline is hidden behind the bar, so mark the expected level */}
                                            {ex > 0 && v > ex ? (
                                                <EasedBottom
                                                    pointerEvents="none"
                                                    bottom={h(ex) - 1}
                                                    style={[styles.expectedMark, { width: barW + 8, backgroundColor: isSel ? T.text : T.mark }]}
                                                />
                                            ) : null}
                                        </Pressable>
                                    );
                                })}
                            </View>

                            {/* Weekday + date under each bar */}
                            <View style={styles.axis}>
                                {data.map((d, i) => {
                                    const date = parseYmd(d.dayKey);
                                    const isSel = selected === i;
                                    const isToday = d.dayKey === todayYmd();
                                    return (
                                        <Pressable key={d.dayKey} onPress={() => setSelected(isSel ? null : i)} style={[styles.axisCell, { width: slotW }]}>
                                            <Text
                                                style={[
                                                    typography.caption2,
                                                    { color: isSel ? T.text : T.muted, fontWeight: isSel || isToday ? "600" : "400" },
                                                ]}
                                            >
                                                {WEEKDAYS[date.getDay()]}
                                            </Text>
                                            <Text
                                                style={[
                                                    typography.caption2,
                                                    styles.axisDate,
                                                    { color: isSel ? T.text : isToday ? accent : T.faint, fontWeight: isSel || isToday ? "600" : "400" },
                                                ]}
                                            >
                                                {MONTHS[date.getMonth()]} {date.getDate()}
                                            </Text>
                                        </Pressable>
                                    );
                                })}
                            </View>
                        </View>
                    </ScrollView>
                ) : (
                    <View style={{ height: CHART_H + 40 }} />
                )}

                {/* Average value, pinned to the right edge while the bars scroll underneath */}
                {avg > 0 && slotW > 0 ? (
                    <EasedTop top={CHART_H - avgY - 16} style={styles.avgLabelWrap}>
                        <Text style={[styles.avgLabel, { color: T.muted }]}>avg {money(avg)}</Text>
                    </EasedTop>
                ) : null}
            </View>

            {hasExpected || n > DAYS_IN_VIEW ? (
            <View style={styles.footer}>
                {hasExpected ? (
                    <View style={styles.key}>
                        <View style={[styles.keySwatch, { backgroundColor: T.bar }]} />
                        <Text style={[typography.caption1, { color: T.muted }]}>Received</Text>
                        <View style={[styles.keySwatch, { borderWidth: 1.5, borderColor: T.bar, marginLeft: 12 }]} />
                        <Text style={[typography.caption1, { color: T.muted }]}>Not received yet</Text>
                    </View>
                ) : (
                    <View />
                )}
                {n > DAYS_IN_VIEW ? <Text style={[typography.caption1, { color: T.faint }]}>Swipe for more days</Text> : null}
            </View>
            ) : null}

            {renderBelow ? (
                <>
                    <View style={[styles.belowSep, { backgroundColor: T.baseline }]} />
                    <Reanimated.View key={metric} entering={fadeIn}>
                        {renderBelow(metric)}
                    </Reanimated.View>
                </>
            ) : null}
        </Reanimated.View>
    );
}

const styles = StyleSheet.create({
    card: { borderRadius: 16, padding: 16, overflow: "hidden" },

    segment: { flexDirection: "row", alignSelf: "flex-start", borderRadius: 9, padding: 2 },
    segItem: { width: SEG_W, alignItems: "center", justifyContent: "center", paddingVertical: 5, borderRadius: 7 },
    segThumb: { position: "absolute", top: 2, bottom: 2, left: 2, width: SEG_W, borderRadius: 7, borderWidth: StyleSheet.hairlineWidth },

    readout: { marginTop: 14, marginBottom: 10 },
    readValue: { fontSize: 22, lineHeight: 28, fontWeight: "700", fontVariant: ["tabular-nums"] },
    readValueGap: { marginTop: 1 },

    chart: { height: CHART_H, flexDirection: "row", alignItems: "flex-end", borderBottomWidth: StyleSheet.hairlineWidth },
    slot: { height: CHART_H, alignItems: "center", justifyContent: "flex-end" },
    expected: { position: "absolute", bottom: 0, borderWidth: 1.5, backgroundColor: "transparent", borderRadius: 5 },
    expectedMark: { position: "absolute", height: 2, borderRadius: 1 },

    avgWrap: { position: "absolute", left: 0, right: 0, zIndex: 1 },
    avgLabelWrap: { position: "absolute", right: 0 },
    avgLabel: { ...typography.caption2, paddingLeft: 4, fontVariant: ["tabular-nums"] },
    dashRow: { flexDirection: "row", gap: 3, overflow: "hidden" },
    dash: { width: 4, height: 1 },

    axis: { flexDirection: "row", paddingTop: 6 },
    axisCell: { alignItems: "center" },
    axisDate: { marginTop: 1, fontVariant: ["tabular-nums"] },

    footer: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 10, minHeight: 16 },
    key: { flexDirection: "row", alignItems: "center", gap: 6 },
    keySwatch: { width: 10, height: 10, borderRadius: 3 },
    belowSep: { height: StyleSheet.hairlineWidth, marginTop: 14, marginHorizontal: -16 },
});
