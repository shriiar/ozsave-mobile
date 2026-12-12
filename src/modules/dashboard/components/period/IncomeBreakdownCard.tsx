// Income by type, iOS style: received vs expected in one card (same "plan vs real" idea as the Income chart).
//   [ Received this period  $4,200.00  ·  of $5,089.00 expected ]
//   [ one row per type: badge, name, received, "of $X expected", progress bar ]
// Tapping a row opens Income filtered to that type and the dashboard's period.
import React, { useMemo } from "react";
import { View, Text, StyleSheet, Pressable } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../../../context/ThemeContext";
import { typography } from "../../../../theme/typography";
import type { IncomeTypeInsights, IncomeTypePieItem } from "./IncomeTypeSectionCard";

type Props = {
    received: IncomeTypePieItem[]; // income.manual by type
    expected: IncomeTypePieItem[]; // income.estimate by type
    receivedInsights?: IncomeTypeInsights;
    expectedInsights?: IncomeTypeInsights;
    periodFrom?: string;
    periodTo?: string;
};

const TYPES: Record<string, { light: string; dark: string }> = {
    tfn: { light: "#D63384", dark: "#F0559E" },
    abn: { light: "#7C3AED", dark: "#9D6BFF" },
    cash: { light: "#30B0C7", dark: "#40C8E0" },
};
const FALLBACK = { light: "#8E8E93", dark: "#98989D" };

function typeLabel(raw: string) {
    const s = String(raw ?? "").trim().toLowerCase();
    if (s === "tfn" || s === "abn") return s.toUpperCase();
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : "Other";
}

function money(n: number) {
    const v = Number.isFinite(n) ? n : 0;
    return `$${v.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function IncomeBreakdownCard(props: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const router = useRouter();

    const T = useMemo(
        () => ({
            card: isDark ? "#1C1C1E" : "#FFFFFF",
            text: isDark ? "#FFFFFF" : "#000000",
            muted: isDark ? "rgba(235,235,245,0.6)" : "rgba(60,60,67,0.6)",
            faint: isDark ? "rgba(235,235,245,0.3)" : "rgba(60,60,67,0.3)",
            sep: isDark ? "rgba(84,84,88,0.6)" : "rgba(60,60,67,0.18)",
            track: isDark ? "rgba(118,118,128,0.3)" : "rgba(118,118,128,0.16)",
            pressed: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)",
            green: isDark ? "#30D158" : "#248A3D",
        }),
        [isDark]
    );

    const rows = useMemo(() => {
        const map = new Map<string, { type: string; received: number; expected: number }>();
        const add = (list: IncomeTypePieItem[], key: "received" | "expected") =>
            (list ?? []).forEach((p) => {
                const type = String(p.incomeType ?? "").toLowerCase();
                const row = map.get(type) ?? { type, received: 0, expected: 0 };
                row[key] += Number(p.amount ?? 0);
                map.set(type, row);
            });
        add(props.received, "received");
        add(props.expected, "expected");
        return [...map.values()]
            .filter((r) => r.received > 0 || r.expected > 0)
            .sort((a, b) => Math.max(b.received, b.expected) - Math.max(a.received, a.expected));
    }, [props.received, props.expected]);

    const totalReceived = rows.reduce((s, r) => s + r.received, 0);
    const totalExpected = rows.reduce((s, r) => s + r.expected, 0);
    const headline = props.receivedInsights?.headline || props.expectedInsights?.headline;

    if (rows.length === 0) {
        return (
            <View style={[styles.card, { backgroundColor: T.card }]}>
                <View style={styles.emptyRow}>
                    <Ionicons name="wallet-outline" size={22} color={T.faint} />
                    <Text style={[typography.subheadline, { color: T.muted, flex: 1 }]}>No income in this period.</Text>
                </View>
            </View>
        );
    }

    const open = (incomeType: string) =>
        router.push({
            pathname: "/income",
            params: {
                incomeType,
                ...(props.periodFrom ? { from: props.periodFrom } : {}),
                ...(props.periodTo ? { to: props.periodTo } : {}),
            },
        });

    return (
        <View style={[styles.card, { backgroundColor: T.card }]}>
            <View style={styles.top}>
                <Text style={[typography.footnote, { color: T.muted }]}>Received this period</Text>
                <Text style={[styles.heroValue, { color: T.text }]}>{money(totalReceived)}</Text>
                {totalExpected > 0 ? (
                    <Text style={[typography.footnote, { color: T.muted }]}>of {money(totalExpected)} expected</Text>
                ) : null}
                {headline ? (
                    <Text style={[typography.footnote, styles.headline, { color: T.muted }]} numberOfLines={2}>
                        {headline}
                    </Text>
                ) : null}
            </View>

            {rows.map((r, i) => {
                const meta = TYPES[r.type] ?? FALLBACK;
                const color = isDark ? meta.dark : meta.light;
                const label = typeLabel(r.type);
                const over = r.expected > 0 && r.received > r.expected + 0.004;
                const progress = r.expected > 0 ? Math.min(1, r.received / r.expected) : 0;
                const sub =
                    r.expected <= 0
                        ? "No estimate"
                        : over
                          ? `${money(r.received - r.expected)} more than the ${money(r.expected)} expected`
                          : `of ${money(r.expected)} expected`;
                return (
                    <View key={r.type}>
                        <View style={[i === 0 ? styles.sep : styles.insetSep, { backgroundColor: T.sep }]} />
                        <Pressable
                            onPress={() => open(r.type)}
                            style={({ pressed }) => [styles.row, pressed && { backgroundColor: T.pressed }]}
                            accessibilityRole="button"
                            accessibilityLabel={`${label}, ${money(r.received)} received, ${sub}`}
                        >
                            <View style={[styles.badge, { backgroundColor: color }]}>
                                {r.type === "cash" ? (
                                    <Ionicons name="cash-outline" size={16} color="#FFFFFF" />
                                ) : (
                                    <Text style={styles.badgeText} numberOfLines={1} adjustsFontSizeToFit>
                                        {label}
                                    </Text>
                                )}
                            </View>
                            <View style={{ flex: 1, minWidth: 0 }}>
                                <View style={styles.titleRow}>
                                    <Text style={[typography.body, { color: T.text, flex: 1 }]} numberOfLines={1}>
                                        {label}
                                    </Text>
                                    <Text style={[typography.body, styles.num, { color: T.text }]}>{money(r.received)}</Text>
                                </View>
                                <Text style={[typography.footnote, { color: over ? T.green : T.muted }]} numberOfLines={1}>
                                    {sub}
                                </Text>
                                {r.expected > 0 ? (
                                    <View style={[styles.track, { backgroundColor: T.track }]}>
                                        <View style={[styles.fill, { width: `${progress * 100}%`, backgroundColor: color }]} />
                                    </View>
                                ) : null}
                            </View>
                            <Ionicons name="chevron-forward" size={16} color={T.faint} />
                        </Pressable>
                    </View>
                );
            })}
        </View>
    );
}

const BADGE = 30;

const styles = StyleSheet.create({
    card: { borderRadius: 16, paddingHorizontal: 16, overflow: "hidden" },
    top: { paddingTop: 14, paddingBottom: 14 },
    heroValue: { fontSize: 28, lineHeight: 34, fontWeight: "700", fontVariant: ["tabular-nums"], marginTop: 1 },
    headline: { marginTop: 8 },

    sep: { height: StyleSheet.hairlineWidth },
    insetSep: { height: StyleSheet.hairlineWidth, marginLeft: BADGE + 12 },

    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 11, marginHorizontal: -16, paddingHorizontal: 16 },
    badge: { width: BADGE, height: BADGE, borderRadius: 8, alignItems: "center", justifyContent: "center", paddingHorizontal: 3 },
    badgeText: { color: "#FFFFFF", fontSize: 10, fontWeight: "700" },
    titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    num: { fontVariant: ["tabular-nums"] },
    track: { height: 5, borderRadius: 2.5, marginTop: 6, overflow: "hidden" },
    fill: { height: "100%", borderRadius: 2.5 },

    emptyRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 16 },
});
