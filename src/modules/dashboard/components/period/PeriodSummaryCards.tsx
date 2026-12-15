// One clean summary card for the shown period (same grouped style as Add / Edit cost):
//   Spent (big)
//   Income so far  ·  Still to come          (about $X a day)
//   N paydays to check · $Y not confirmed      (only when there are some)
// Each part opens the list it comes from.
import React, { useMemo } from "react";
import { View, Text, StyleSheet, Pressable } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../../../context/ThemeContext";
import { typography } from "../../../../theme/typography";
import { accentColor } from "../../../../theme/accent";

type Props = {
    rangeLabel: string;
    totalCost: number;
    /** received in the period */
    manualIncome: number;
    /** paydays ahead in the period */
    toCome: number;
    /** paydays in the period whose day has passed but aren't confirmed */
    notConfirmed: number;
    perDay?: number;
    /** paydays waiting to be confirmed, any date */
    toConfirmCount: number;
    // Currently displayed dashboard period (YYYY-MM-DD), so tapping lands on a pre-filtered list.
    periodFrom?: string;
    periodTo?: string;
};

function money(n: number) {
    const v = Number.isFinite(n) ? n : 0;
    return `$${v.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function roundMoney(n: number) {
    const v = Number.isFinite(n) ? n : 0;
    return `$${Math.round(v).toLocaleString("en-AU")}`;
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
            accent: accentColor(isDark),
        }),
        [isDark]
    );

    const openIncome = () => router.push({ pathname: "/income" });
    const count = props.toConfirmCount;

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

            {/* Income so far · Still to come */}
            <Pressable
                onPress={openIncome}
                style={({ pressed }) => [pressed ? { backgroundColor: T.pressed } : null]}
                accessibilityRole="button"
                accessibilityLabel={`Income so far ${money(props.manualIncome)}, still to come ${money(props.toCome)}. Open income`}
            >
                <View style={styles.incomeRow}>
                    <View style={styles.incomeCell}>
                        <Text style={[typography.footnote, { color: T.muted }]}>Income so far</Text>
                        <Text style={[styles.incomeValue, { color: T.income }]} numberOfLines={1} adjustsFontSizeToFit>
                            {money(props.manualIncome)}
                        </Text>
                    </View>
                    <View style={[styles.vSeparator, { backgroundColor: T.separator }]} />
                    <View style={styles.incomeCell}>
                        <Text style={[typography.footnote, { color: T.muted }]}>Still to come</Text>
                        <Text style={[styles.incomeValue, { color: T.text }]} numberOfLines={1} adjustsFontSizeToFit>
                            {money(props.toCome)}
                        </Text>
                    </View>
                </View>
                {props.perDay ? (
                    <Text style={[typography.caption1, styles.perDay, { color: T.muted }]}>About {roundMoney(props.perDay)} a day</Text>
                ) : (
                    <View style={{ height: 6 }} />
                )}
            </Pressable>

            {/* Paydays waiting for a tap */}
            {count > 0 || props.notConfirmed > 0 ? (
                <>
                    <View style={[styles.separator, { backgroundColor: T.separator }]} />
                    <Pressable onPress={openIncome} style={({ pressed }) => [styles.confirmRow, pressed ? { backgroundColor: T.pressed } : null]} accessibilityRole="button">
                        <Ionicons name="time-outline" size={18} color={T.accent} />
                        <View style={{ flex: 1 }}>
                            <Text style={[typography.subheadlineEmphasized, { color: T.text }]}>
                                {count > 0 ? `${count} ${count === 1 ? "payday" : "paydays"} to check` : "Paydays to check"}
                            </Text>
                            {props.notConfirmed > 0 ? (
                                <Text style={[typography.footnote, { color: T.muted }]}>{money(props.notConfirmed)} not confirmed yet in these dates</Text>
                            ) : null}
                        </View>
                        <Ionicons name="chevron-forward" size={16} color={T.chevron} />
                    </Pressable>
                </>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    card: { borderRadius: 16, overflow: "hidden" },
    spent: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 14 },
    spentValue: { fontSize: 34, lineHeight: 41, fontWeight: "700", letterSpacing: -0.4, fontVariant: ["tabular-nums"], marginTop: 2 },
    separator: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
    incomeRow: { flexDirection: "row" },
    incomeCell: { flex: 1, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
    vSeparator: { width: StyleSheet.hairlineWidth, marginVertical: 10 },
    incomeValue: { ...typography.bodyEmphasized, fontVariant: ["tabular-nums"], marginTop: 2 },
    perDay: { paddingHorizontal: 16, paddingBottom: 12 },
    confirmRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
});
