// Income for the period, one row per pay (one-off money together), iOS style:
//   Woolworths    $1,640 of $3,440   [bar: received part solid, the rest faint]
// Tapping a row opens Income for the same dates.
import React, { useMemo } from "react";
import { View, Text, StyleSheet, Pressable } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@/src/components/Icon";
import { useTheme } from "../../../../context/ThemeContext";
import { typography } from "../../../../theme/typography";
import type { IncomeByPayItem } from "./types";

/** embedded: inside another card (Money in and out), so no card, no "Received" heading (the chart shows the total) */
type Props = { items: IncomeByPayItem[]; embedded?: boolean; periodFrom?: string; periodTo?: string };

function money(n: number) {
    const v = Number.isFinite(n) ? n : 0;
    return `$${v.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function IncomeBreakdownCard({ items, embedded = false, periodFrom, periodTo }: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const router = useRouter();
    const T = useMemo(
        () => ({
            card: isDark ? "#1C1C1E" : "#FFFFFF",
            pressed: isDark ? "#2C2C2E" : "#F2F2F7",
            separator: isDark ? "rgba(84,84,88,0.55)" : "rgba(60,60,67,0.14)",
            text: isDark ? "#FFFFFF" : "#000000",
            muted: isDark ? "rgba(235,235,245,0.6)" : "rgba(60,60,67,0.6)",
            chevron: isDark ? "rgba(235,235,245,0.3)" : "rgba(60,60,67,0.3)",
            green: isDark ? "#30D158" : "#248A3D",
            track: isDark ? "rgba(48,209,88,0.18)" : "rgba(52,199,89,0.16)",
        }),
        [isDark]
    );

    const received = items.reduce((s, r) => s + r.received, 0);
    const total = items.reduce((s, r) => s + r.total, 0);

    if (!items.length && embedded) {
        return (
            <Text style={[typography.subheadline, { color: T.muted, paddingTop: 14 }]}>
                No income in these dates. Set up your pay on the Income tab.
            </Text>
        );
    }
    if (!items.length) {
        return (
            <Pressable onPress={() => router.push({ pathname: "/income" })} style={({ pressed }) => [styles.card, styles.empty, { backgroundColor: pressed ? T.pressed : T.card }]} accessibilityRole="button">
                <Ionicons name="briefcase-outline" size={20} color={T.muted} />
                <Text style={[typography.subheadline, { color: T.muted, flex: 1 }]}>No income in these dates. Set up your pay on the Income tab.</Text>
                <Ionicons name="chevron-forward" size={16} color={T.chevron} />
            </Pressable>
        );
    }

    return (
        <View style={embedded ? styles.embedded : [styles.card, { backgroundColor: T.card }]}>
            {embedded ? null : (
                <View style={styles.head}>
                    <Text style={[typography.footnote, { color: T.muted }]}>Received</Text>
                    <Text style={[styles.headValue, { color: T.text }]}>
                        {money(received)}
                        {total > received ? <Text style={[typography.footnote, { color: T.muted }]}>{`  of ${money(total)}`}</Text> : null}
                    </Text>
                </View>
            )}
            {items.map((r, i) => {
                const pct = r.total > 0 ? Math.min(1, r.received / r.total) : 0;
                return (
                    <Pressable
                        key={r.pay ?? "one-off"}
                        onPress={() =>
                            router.push({
                                pathname: "/income",
                                params: {
                                    ...(periodFrom ? { from: periodFrom } : {}),
                                    ...(periodTo ? { to: periodTo } : {}),
                                    opened: String(Date.now()),
                                },
                            })
                        }
                        style={({ pressed }) => [styles.row, pressed ? { backgroundColor: T.pressed } : null]}
                        accessibilityRole="button"
                        accessibilityLabel={`${r.name}, ${money(r.received)} received${r.notReceived > 0 ? `, ${money(r.notReceived)} not yet` : ""}`}
                    >
                        {embedded && i === 0 ? null : <View style={[styles.sep, { backgroundColor: T.separator }]} />}
                        <View style={{ flex: 1, gap: 6 }}>
                            <View style={styles.rowTop}>
                                <Text style={[typography.body, { color: T.text, flex: 1 }]} numberOfLines={1}>
                                    {r.name}
                                </Text>
                                <Text style={[typography.subheadline, styles.num, { color: T.text }]}>
                                    {money(r.received)}
                                    {r.notReceived > 0 ? <Text style={{ color: T.muted }}>{` of ${money(r.total)}`}</Text> : null}
                                </Text>
                            </View>
                            <View style={[styles.track, { backgroundColor: T.track }]}>
                                <View style={[styles.fill, { width: `${pct * 100}%`, backgroundColor: T.green }]} />
                            </View>
                        </View>
                        <Ionicons name="chevron-forward" size={16} color={T.chevron} />
                    </Pressable>
                );
            })}
        </View>
    );
}

const styles = StyleSheet.create({
    card: { borderRadius: 16, overflow: "hidden" },
    embedded: { marginHorizontal: -16, marginBottom: -16, paddingTop: 2 },
    empty: { flexDirection: "row", alignItems: "center", gap: 10, padding: 16 },
    head: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10 },
    headValue: { ...typography.title3, fontWeight: "700", fontVariant: ["tabular-nums"], marginTop: 2 },
    row: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
    rowTop: { flexDirection: "row", alignItems: "center", gap: 8 },
    num: { fontVariant: ["tabular-nums"] },
    sep: { position: "absolute", top: 0, left: 16, right: 0, height: StyleSheet.hairlineWidth },
    track: { height: 6, borderRadius: 3, overflow: "hidden" },
    fill: { height: 6, borderRadius: 3 },
});
