// "Compared with May": this period against the previous calendar period, iOS style.
//   [ Spent / Income received / Left over  ·  previous amount underneath  ·  change badge ]
// Green means better for you (spending down, income or left over up), red means worse.
import React, { useMemo } from "react";
import { View, Text, StyleSheet } from "react-native";
import { useTheme } from "../../../../context/ThemeContext";
import { typography } from "../../../../theme/typography";

type Summary = {
    cost: number;
    income: { manual: number; estimate: number };
    netConfirmed: number;
    netProjected?: number;
};

type Comparison = {
    prev: {
        cost: number;
        income: { manual: number; estimate: number };
        netConfirmed: number;
        netProjected: number;
    };
    delta: {
        cost: number;
        manual: number;
        estimate: number;
        netConfirmed: number;
        netProjected: number;
    };
    deltaPct: {
        cost: number | null;
        manual: number | null;
        estimate: number | null;
        netConfirmed: number | null;
        netProjected: number | null;
    };
};

type Props = {
    /** The previous period by name: "May", "last week", "30 Nov – 13 Dec". */
    previousLabel: string;
    summary: Summary;
    comparison?: Comparison | null;
};

function money(n: number) {
    const v = Number.isFinite(n) ? n : 0;
    const s = `$${Math.abs(v).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    return v < 0 ? `−${s}` : s;
}

export function TrendVsPreviousCard({ previousLabel, summary, comparison }: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";

    const T = useMemo(
        () => ({
            card: isDark ? "#1C1C1E" : "#FFFFFF",
            text: isDark ? "#FFFFFF" : "#000000",
            muted: isDark ? "rgba(235,235,245,0.6)" : "rgba(60,60,67,0.6)",
            sep: isDark ? "rgba(84,84,88,0.6)" : "rgba(60,60,67,0.18)",
            goodBg: isDark ? "rgba(48,209,88,0.18)" : "rgba(52,199,89,0.14)",
            goodFg: isDark ? "#30D158" : "#1B7A35",
            badBg: isDark ? "rgba(255,69,58,0.18)" : "rgba(255,59,48,0.12)",
            badFg: isDark ? "#FF6961" : "#C4161C",
            sameBg: isDark ? "rgba(118,118,128,0.24)" : "rgba(118,118,128,0.12)",
        }),
        [isDark]
    );

    if (!comparison) {
        return (
            <View style={[styles.card, { backgroundColor: T.card }]}>
                <Text style={[typography.subheadline, styles.empty, { color: T.muted }]}>
                    Nothing to compare with yet.
                </Text>
            </View>
        );
    }

    const rows = [
        {
            key: "spent",
            label: "Spent",
            value: summary.cost,
            prev: comparison.prev.cost,
            delta: comparison.delta.cost,
            pct: comparison.deltaPct.cost,
            goodWhenDown: true,
        },
        {
            key: "income",
            label: "Income received",
            value: summary.income.manual,
            prev: comparison.prev.income.manual,
            delta: comparison.delta.manual,
            pct: comparison.deltaPct.manual,
            goodWhenDown: false,
        },
        {
            key: "left",
            label: "Left over",
            value: summary.netConfirmed,
            prev: comparison.prev.netConfirmed,
            delta: comparison.delta.netConfirmed,
            pct: comparison.deltaPct.netConfirmed,
            goodWhenDown: false,
        },
    ];

    return (
        <View style={[styles.card, { backgroundColor: T.card }]}>
            <Text style={[typography.footnote, styles.title, { color: T.muted }]}>Compared with {previousLabel}</Text>
            {rows.map((r) => {
                const changed = Math.abs(r.delta) >= 0.005;
                const up = r.delta > 0;
                const good = changed && (r.goodWhenDown ? !up : up);
                // A percentage only means something from a positive amount to a non-negative one
                // (from −$784 to +$2,913 is not "472%"), otherwise show the dollar change
                const badgeText = !changed
                    ? "Same"
                    : r.pct !== null && Number.isFinite(r.pct) && r.prev >= 0.005 && r.value >= 0
                      ? `${up ? "▲" : "▼"} ${Math.abs(Math.round(r.pct))}%`
                      : `${up ? "▲" : "▼"} ${money(Math.abs(r.delta))}`;
                return (
                    <View key={r.key}>
                        <View style={[styles.sep, { backgroundColor: T.sep }]} />
                        <View style={styles.row}>
                            <View style={{ flex: 1, minWidth: 0 }}>
                                <Text style={[typography.body, { color: T.text }]}>{r.label}</Text>
                                <Text style={[typography.footnote, { color: T.muted }]} numberOfLines={1}>
                                    {capitalise(previousLabel)} {money(r.prev)}
                                </Text>
                            </View>
                            <View style={styles.right}>
                                <Text style={[typography.body, styles.num, { color: T.text }]}>{money(r.value)}</Text>
                                <View
                                    style={[
                                        styles.badge,
                                        { backgroundColor: !changed ? T.sameBg : good ? T.goodBg : T.badBg },
                                    ]}
                                >
                                    <Text
                                        style={[
                                            typography.caption1,
                                            styles.badgeText,
                                            { color: !changed ? T.muted : good ? T.goodFg : T.badFg },
                                        ]}
                                    >
                                        {badgeText}
                                    </Text>
                                </View>
                            </View>
                        </View>
                    </View>
                );
            })}
        </View>
    );
}

const capitalise = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

const styles = StyleSheet.create({
    card: { borderRadius: 16, paddingHorizontal: 16, overflow: "hidden" },
    title: { paddingTop: 14, paddingBottom: 10 },
    sep: { height: StyleSheet.hairlineWidth },
    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
    right: { alignItems: "flex-end", gap: 3 },
    num: { fontVariant: ["tabular-nums"] },
    badge: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 1 },
    badgeText: { fontWeight: "600", fontVariant: ["tabular-nums"] },
    empty: { paddingVertical: 16 },
});
