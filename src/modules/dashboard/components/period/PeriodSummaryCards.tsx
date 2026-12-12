// One clean summary card for the shown period (same grouped style as Add / Edit cost):
//   Spent (big)  ·  Income  ·  Expected income
// Each part opens the list it comes from, filtered to the same dates.
import React, { useMemo } from "react";
import { View, Text, StyleSheet, Pressable } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../../../context/ThemeContext";
import { typography } from "../../../../theme/typography";

type Props = {
    rangeLabel: string;
    totalCost: number;
    manualIncome: number;
    estimatedIncome: number;
    // Currently displayed dashboard period (YYYY-MM-DD), so tapping lands on a pre-filtered list.
    periodFrom?: string;
    periodTo?: string;
};

function money(n: number) {
    const v = Number.isFinite(n) ? n : 0;
    return `$${v.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function PeriodSummaryCards(props: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const router = useRouter();

    const dateParams = useMemo(() => {
        const p: Record<string, string> = {};
        if (props.periodFrom) p.from = props.periodFrom;
        if (props.periodTo) p.to = props.periodTo;
        return p;
    }, [props.periodFrom, props.periodTo]);

    const T = useMemo(
        () => ({
            card: isDark ? "#1C1C1E" : "#FFFFFF",
            pressed: isDark ? "#2C2C2E" : "#F2F2F7",
            separator: isDark ? "rgba(84,84,88,0.55)" : "rgba(60,60,67,0.14)",
            text: isDark ? "#FFFFFF" : "#000000",
            muted: isDark ? "rgba(235,235,245,0.6)" : "rgba(60,60,67,0.6)",
            chevron: isDark ? "rgba(235,235,245,0.3)" : "rgba(60,60,67,0.3)",
            income: isDark ? "#30D158" : "#248A3D",
        }),
        [isDark]
    );

    return (
        <View style={[styles.card, { backgroundColor: T.card }]}>
            {/* Spent */}
            <Pressable
                onPress={() => router.push({ pathname: "/cost", params: dateParams })}
                style={({ pressed }) => [styles.spent, pressed ? { backgroundColor: T.pressed } : null]}
                accessibilityRole="button"
                accessibilityLabel={`Spent ${money(props.totalCost)}. Open costs`}
            >
                <View style={{ flex: 1 }}>
                    <Text style={[typography.subheadline, { color: T.muted }]}>Spent</Text>
                    <Text style={[styles.spentValue, { color: T.text }]} numberOfLines={1} adjustsFontSizeToFit>
                        {money(props.totalCost)}
                    </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={T.chevron} />
            </Pressable>

            <View style={[styles.separator, { backgroundColor: T.separator }]} />

            {/* Income · Expected income */}
            <View style={styles.incomeRow}>
                <Pressable
                    onPress={() => router.push({ pathname: "/income", params: { source: "manual", ...dateParams } })}
                    style={({ pressed }) => [styles.incomeCell, pressed ? { backgroundColor: T.pressed } : null]}
                    accessibilityRole="button"
                    accessibilityLabel={`Income ${money(props.manualIncome)}. Open income`}
                >
                    <Text style={[typography.footnote, { color: T.muted }]}>Income</Text>
                    <Text style={[styles.incomeValue, { color: T.income }]} numberOfLines={1} adjustsFontSizeToFit>
                        {money(props.manualIncome)}
                    </Text>
                </Pressable>
                <View style={[styles.vSeparator, { backgroundColor: T.separator }]} />
                <Pressable
                    onPress={() => router.push({ pathname: "/income", params: { source: "estimate", ...dateParams } })}
                    style={({ pressed }) => [styles.incomeCell, pressed ? { backgroundColor: T.pressed } : null]}
                    accessibilityRole="button"
                    accessibilityLabel={`Expected income ${money(props.estimatedIncome)}. Open expected income`}
                >
                    <Text style={[typography.footnote, { color: T.muted }]}>Expected income</Text>
                    <Text style={[styles.incomeValue, { color: T.text }]} numberOfLines={1} adjustsFontSizeToFit>
                        {money(props.estimatedIncome)}
                    </Text>
                </Pressable>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    card: { borderRadius: 16, overflow: "hidden" },
    spent: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 14 },
    spentValue: { fontSize: 34, lineHeight: 41, fontWeight: "700", letterSpacing: -0.4, fontVariant: ["tabular-nums"], marginTop: 2 },
    separator: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
    incomeRow: { flexDirection: "row" },
    incomeCell: { flex: 1, paddingHorizontal: 16, paddingVertical: 12 },
    vSeparator: { width: StyleSheet.hairlineWidth, marginVertical: 10 },
    incomeValue: { ...typography.bodyEmphasized, fontVariant: ["tabular-nums"], marginTop: 2 },
});
