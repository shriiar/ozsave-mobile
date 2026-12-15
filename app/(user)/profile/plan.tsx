// app/(user)/profile/plan.tsx
//
// Plan, opened from Profile: which plan you're on (everyone is on Free for now), what it
// includes, and how many receipt scans are left today. Nothing to buy yet.
import React from "react";
import { View, Text, ScrollView, StyleSheet, ActivityIndicator } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme } from "../../../src/context/ThemeContext";
import { typography } from "../../../src/theme/typography";
import { SectionHeader, Separator, useTokens } from "../../../src/modules/cost/AddCostModal";
import { SubpageHeader, profileStyles } from "../../../src/modules/profile/ProfileUI";
import { scansLeftText, useMyPlan } from "../../../src/modules/plan/api";

export default function PlanScreen() {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const insets = useSafeAreaInsets();
    const { data: plan, isLoading, isError } = useMyPlan();

    const scans = plan?.receiptScans;

    return (
        <View style={{ flex: 1, backgroundColor: T.page }}>
            <SubpageHeader title="Plan" isDark={isDark} />
            <ScrollView
                contentInsetAdjustmentBehavior="never"
                contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: insets.bottom + 110, gap: 12 }}
            >
                {/* The plan */}
                <View style={[profileStyles.card, styles.hero, { backgroundColor: T.card }]}>
                    <View style={[styles.heroIcon, { backgroundColor: T.accentSoft }]}>
                        <Ionicons name="sparkles" size={26} color={T.accent} />
                    </View>
                    <Text style={[typography.title2, { color: T.text, fontWeight: "700", marginTop: 10 }]}>
                        {plan?.name ?? "Free"} plan
                    </Text>
                    <Text style={[typography.subheadline, { color: T.muted, marginTop: 4, textAlign: "center" }]}>
                        Everything in OzSave, with a few receipt scans each day.
                    </Text>
                </View>

                {/* What it includes */}
                <SectionHeader title="INCLUDED" T={T} />
                <View style={[profileStyles.card, { backgroundColor: T.card }]}>
                    <View style={styles.row}>
                        <View style={[styles.iconSquare, { backgroundColor: T.accent }]}>
                            <Ionicons name="scan" size={16} color="#FFFFFF" />
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={[typography.body, { color: T.text }]}>Receipt scanning</Text>
                            <Text style={[typography.footnote, { color: T.muted, marginTop: 1 }]}>
                                {isLoading
                                    ? "Checking today's scans…"
                                    : isError || !scans
                                      ? "Couldn't check today's scans"
                                      : `${scansLeftText(scans.leftToday)} · more at midnight`}
                            </Text>
                        </View>
                        {isLoading ? (
                            <ActivityIndicator />
                        ) : (
                            <Text style={[typography.body, { color: T.muted }]}>{scans ? `${scans.perDay} a day` : ""}</Text>
                        )}
                    </View>

                    {/* Today's scans as dots: filled = still left */}
                    {scans ? (
                        <View style={styles.dots} accessible accessibilityLabel={scansLeftText(scans.leftToday)}>
                            {Array.from({ length: scans.perDay }, (_, i) => (
                                <View
                                    key={i}
                                    style={[
                                        styles.dot,
                                        { backgroundColor: i < scans.leftToday ? T.accent : T.chip },
                                    ]}
                                />
                            ))}
                        </View>
                    ) : null}

                    <Separator T={T} inset={58} />
                    <View style={styles.row}>
                        <View style={[styles.iconSquare, { backgroundColor: "#AF52DE" }]}>
                            <Ionicons name="sparkles" size={16} color="#FFFFFF" />
                        </View>
                        <Text style={[typography.body, { color: T.text, flex: 1 }]}>More AI features</Text>
                        <View style={[styles.soonPill, { backgroundColor: T.chip }]}>
                            <Text style={[typography.caption1, { color: T.muted, fontWeight: "600" }]}>Coming soon</Text>
                        </View>
                    </View>
                </View>
                <Text style={[typography.footnote, { color: T.muted }, profileStyles.footnote]}>
                    Out of scans for today? You can still add any cost by hand.
                </Text>
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    hero: { alignItems: "center", paddingVertical: 24, paddingHorizontal: 24 },
    heroIcon: { width: 56, height: 56, borderRadius: 16, alignItems: "center", justifyContent: "center" },
    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10, minHeight: 50 },
    iconSquare: { width: 30, height: 30, borderRadius: 7, alignItems: "center", justifyContent: "center" },
    dots: { flexDirection: "row", gap: 6, paddingLeft: 58, paddingBottom: 12, marginTop: -2 },
    dot: { width: 22, height: 6, borderRadius: 3 },
    soonPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
});
