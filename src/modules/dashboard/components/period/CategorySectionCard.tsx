// Expense breakdown, iOS style (like Screen Time's category bar):
//   [ Spent by category · one bar split by category colour ]
//   [ one row per category: coloured icon, name, share (+ change vs previous), amount › ]
//   [ top 5, eased "Show all N categories" for the rest ]
// Tapping a row opens Costs filtered to that category and the dashboard's period.
import React, { useMemo, useState } from "react";
import { View, Text, StyleSheet, Pressable } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@/src/components/Icon";
import { useTheme } from "../../../../context/ThemeContext";
import { typography } from "../../../../theme/typography";
import { accentColor } from "../../../../theme/accent";
import { Expandable } from "../../../cost/AddCostModal";

export type CategoryPieItem = {
    category: string;
    amount: number;
    percent: number;
};

export type CategoryInsights = {
    headline?: string | null;
    top3?: Array<{
        category: string;
        current: number;
        delta?: number;
        currentSharePct?: number;
    }>;
};

type Props = {
    pie: CategoryPieItem[];
    categoryInsights?: CategoryInsights;
    // Dashboard's currently displayed period, so tapping a category row can
    // jump to Cost pre-filtered to exactly what was tapped.
    periodFrom?: string;
    periodTo?: string;
    /** Inside another card (Money in and out): no card of its own, no empty message box */
    embedded?: boolean;
};

const PREVIEW_COUNT = 5;

// iOS system colours (dark variants are a touch brighter), one per category (Apple has 13, so Personal care
// shares pink with Health and Travel shares indigo with Subscriptions; their icons differ) so a
// category keeps its colour whatever else is in the period. Shared with the spending pattern.
export const CAT: Record<string, { icon: keyof typeof Ionicons.glyphMap; light: string; dark: string }> = {
    groceries: { icon: "cart-outline", light: "#34C759", dark: "#30D158" },
    rent: { icon: "home-outline", light: "#FF3B30", dark: "#FF453A" },
    utilities: { icon: "flash-outline", light: "#32ADE6", dark: "#64D2FF" },
    transport: { icon: "bus-outline", light: "#FF9500", dark: "#FF9F0A" },
    private_transport: { icon: "car-outline", light: "#A2845E", dark: "#AC8E68" },
    eating_out: { icon: "restaurant-outline", light: "#30B0C7", dark: "#40C8E0" },
    shopping: { icon: "bag-outline", light: "#FFCC00", dark: "#FFD60A" },
    health: { icon: "medkit-outline", light: "#FF2D55", dark: "#FF375F" },
    entertainment: { icon: "film-outline", light: "#AF52DE", dark: "#BF5AF2" },
    education: { icon: "school-outline", light: "#00C7BE", dark: "#63E6E2" },
    subscriptions: { icon: "repeat-outline", light: "#5856D6", dark: "#5E5CE6" },
    personal_care: { icon: "sparkles-outline", light: "#FF2D55", dark: "#FF375F" }, // Apple pink, like Health (the icon tells them apart)
    insurance: { icon: "shield-checkmark-outline", light: "#007AFF", dark: "#0A84FF" },
    travel: { icon: "airplane-outline", light: "#5856D6", dark: "#5E5CE6" }, // Apple indigo, like Subscriptions (the icon tells them apart)
};
export const FALLBACK = { icon: "pricetag-outline" as const, light: "#8E8E93", dark: "#98989D" };

const LABEL_OVERRIDES: Record<string, string> = {
    transport: "Public transport",
    private_transport: "Private transport",
    travel: "Travel and holidays",
};

export function catLabel(raw: string) {
    const key = String(raw ?? "").trim().toLowerCase();
    if (!key) return "Other";
    if (LABEL_OVERRIDES[key]) return LABEL_OVERRIDES[key];
    const s = key.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
    return s.charAt(0).toUpperCase() + s.slice(1);
}

function money(n: number) {
    const v = Number.isFinite(n) ? n : 0;
    return `$${v.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function CategorySectionCard(props: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const router = useRouter();
    const [showAll, setShowAll] = useState(false);

    const T = useMemo(
        () => ({
            card: isDark ? "#1C1C1E" : "#FFFFFF",
            text: isDark ? "#FFFFFF" : "#000000",
            muted: isDark ? "rgba(235,235,245,0.6)" : "rgba(60,60,67,0.6)",
            faint: isDark ? "rgba(235,235,245,0.3)" : "rgba(60,60,67,0.3)",
            sep: isDark ? "rgba(84,84,88,0.6)" : "rgba(60,60,67,0.18)",
            track: isDark ? "rgba(118,118,128,0.3)" : "rgba(118,118,128,0.16)",
            pressed: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)",
            up: isDark ? "#FF453A" : "#D70015", // spending more than before
            down: isDark ? "#30D158" : "#248A3D", // spending less
        }),
        [isDark]
    );

    const rows = useMemo(() => {
        const list = (props.pie ?? []).filter((p) => Number(p.amount ?? 0) > 0);
        const total = list.reduce((s, p) => s + Number(p.amount ?? 0), 0);
        // Only a real change: if the category had nothing before, the "change" is just its whole amount
        const deltas = new Map(
            (props.categoryInsights?.top3 ?? [])
                .filter((t) => t.delta != null && Math.abs(Number(t.current ?? 0) - Number(t.delta)) > 0.01)
                .map((t) => [String(t.category).toLowerCase(), t.delta])
        );
        return [...list]
            .sort((a, b) => Number(b.amount) - Number(a.amount))
            .map((p) => {
                const key = String(p.category).toLowerCase();
                const meta = CAT[key] ?? FALLBACK;
                const amount = Number(p.amount ?? 0);
                return {
                    category: p.category,
                    label: catLabel(p.category),
                    icon: meta.icon,
                    color: isDark ? meta.dark : meta.light,
                    amount,
                    // Work the share out here so every row adds up to 100% of what's shown
                    share: total > 0 ? (amount / total) * 100 : 0,
                    delta: deltas.get(key),
                };
            });
    }, [props.pie, props.categoryInsights?.top3, isDark]);

    const openCategory = (category: string) =>
        router.push({
            pathname: "/cost",
            params: {
                category,
                ...(props.periodFrom ? { from: props.periodFrom } : {}),
                ...(props.periodTo ? { to: props.periodTo } : {}),
                opened: String(Date.now()),
            },
        });

    const cardStyle = props.embedded ? styles.embedded : [styles.card, { backgroundColor: T.card }];

    if (rows.length === 0) {
        if (props.embedded) {
            return (
                <Text style={[typography.subheadline, styles.embeddedEmpty, { color: T.muted }]}>
                    No spending in these dates.
                </Text>
            );
        }
        return (
            <View style={[styles.card, { backgroundColor: T.card }]}>
                <View style={styles.emptyRow}>
                    <Ionicons name="pie-chart-outline" size={22} color={T.faint} />
                    <Text style={[typography.subheadline, { color: T.muted, flex: 1 }]}>
                        No spending by category in this period.
                    </Text>
                </View>
            </View>
        );
    }

    const first = rows.slice(0, PREVIEW_COUNT);
    const more = rows.slice(PREVIEW_COUNT);

    const renderRow = (r: (typeof rows)[number], isFirst: boolean) => {
        const pct = r.share < 1 ? "<1%" : `${Math.round(r.share)}%`;
        const d = Number(r.delta ?? 0);
        const showDelta = r.delta != null && Math.abs(d) >= 0.01;
        return (
            <View key={r.category}>
                {!isFirst ? <View style={[styles.insetSep, { backgroundColor: T.sep }]} /> : null}
                <Pressable
                    onPress={() => openCategory(r.category)}
                    style={({ pressed }) => [styles.row, pressed && { backgroundColor: T.pressed }]}
                    accessibilityRole="button"
                    accessibilityLabel={`${r.label}, ${money(r.amount)}, ${pct} of spending`}
                >
                    <View style={[styles.icon, { backgroundColor: r.color }]}>
                        <Ionicons name={r.icon} size={16} color="#FFFFFF" />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={[typography.body, { color: T.text }]} numberOfLines={1}>
                            {r.label}
                        </Text>
                        <Text style={[typography.footnote, { color: T.muted }]} numberOfLines={1}>
                            {pct}
                            {showDelta ? (
                                <Text style={{ color: d > 0 ? T.up : T.down }}>
                                    {"  "}
                                    {d > 0 ? "▲" : "▼"} {money(Math.abs(d))} vs before
                                </Text>
                            ) : null}
                        </Text>
                    </View>
                    <Text style={[typography.body, styles.num, { color: T.text }]}>{money(r.amount)}</Text>
                    <Ionicons name="chevron-forward" size={16} color={T.faint} />
                </Pressable>
            </View>
        );
    };

    return (
        <View style={cardStyle}>
            <View style={styles.top}>
                <Text style={[typography.footnote, { color: T.muted }]}>
                    {props.categoryInsights?.headline || "Spent by category"}
                </Text>
                {/* One bar split by category, widest first (left out under the chart: one set of bars is enough) */}
                {props.embedded ? null : (
                    <View style={[styles.bar, { backgroundColor: T.track }]}>
                        {rows.map((r, i) => (
                            <View
                                key={r.category}
                                style={{
                                    flex: r.share,
                                    backgroundColor: r.color,
                                    marginLeft: i === 0 ? 0 : 2,
                                }}
                            />
                        ))}
                    </View>
                )}
            </View>

            <View style={[styles.sep, { backgroundColor: T.sep }]} />
            {first.map((r, i) => renderRow(r, i === 0))}
            {more.length > 0 ? (
                <>
                    <Expandable open={showAll}>{more.map((r) => renderRow(r, false))}</Expandable>
                    <View style={[styles.insetSep, { backgroundColor: T.sep }]} />
                    <Pressable
                        onPress={() => setShowAll((v) => !v)}
                        style={({ pressed }) => [styles.moreRow, pressed && { backgroundColor: T.pressed }]}
                        accessibilityRole="button"
                    >
                        <Text style={[typography.subheadline, { color: accentColor(isDark), flex: 1 }]}>
                            {showAll ? "Show less" : `Show all ${rows.length} categories`}
                        </Text>
                        <Ionicons name={showAll ? "chevron-up" : "chevron-down"} size={16} color={T.faint} />
                    </Pressable>
                </>
            ) : null}
        </View>
    );
}

const ICON = 30;

const styles = StyleSheet.create({
    card: { borderRadius: 16, paddingHorizontal: 16, overflow: "hidden" },
    embedded: { marginBottom: -16 },
    embeddedEmpty: { paddingTop: 14 },
    top: { paddingTop: 14, paddingBottom: 14 },
    bar: { flexDirection: "row", height: 10, borderRadius: 5, overflow: "hidden", marginTop: 10 },

    sep: { height: StyleSheet.hairlineWidth },
    insetSep: { height: StyleSheet.hairlineWidth, marginLeft: ICON + 12 },

    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, marginHorizontal: -16, paddingHorizontal: 16 },
    icon: { width: ICON, height: ICON, borderRadius: 8, alignItems: "center", justifyContent: "center" },
    num: { fontVariant: ["tabular-nums"] },

    moreRow: { flexDirection: "row", alignItems: "center", paddingVertical: 12, paddingLeft: ICON + 28, paddingRight: 16, marginHorizontal: -16 },
    emptyRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 16 },
});
