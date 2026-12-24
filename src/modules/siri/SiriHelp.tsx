// Profile > Siri: how to make your own "Add a cost" shortcut in the Shortcuts app, so "Hey Siri, add a cost"
// works every time (no app name in it for Siri to mishear, and no "OzSave or Notes?" question). The button opens
// a new, empty shortcut; the person adds OzSave's "Add a cost" action (plugins/siri/OzSaveShortcuts.swift)
// themselves. The app never adds a shortcut for them. Bills aren't offered: they're added rarely.
import React from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { SectionHeader, Separator, useTokens } from "../cost/AddCostModal";
import { SubpageHeader, profileStyles } from "../profile/ProfileUI";

const STEPS = [
    "Tap Create shortcut below.",
    "Search for OzSave and tap “Add a cost”. If you see Edit first, tap it.",
    "Tap the name at the top, choose Rename, and call it “Add a cost”.",
];

function openNewShortcut() {
    Linking.openURL("shortcuts://create-shortcut").catch(() => Linking.openURL("shortcuts://").catch(() => {}));
}

export default function SiriHelp() {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const insets = useSafeAreaInsets();

    return (
        <View style={{ flex: 1, backgroundColor: T.page }}>
            <SubpageHeader title="Siri" isDark={isDark} />
            <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 96, gap: 8 }}>
                <Text style={[typography.body, { color: T.muted }, styles.intro]}>
                    Add a cost by saying “Hey Siri, add a cost”. Set it up once in the Shortcuts app.
                </Text>

                <SectionHeader title="SET IT UP" T={T} />
                <View style={[profileStyles.card, { backgroundColor: T.card }]}>
                    {STEPS.map((step, i) => (
                        <View key={step}>
                            {i > 0 ? <Separator T={T} inset={58} /> : null}
                            <View style={styles.row}>
                                <View style={[styles.stepDot, { backgroundColor: T.chip }]}>
                                    <Text style={[typography.footnoteEmphasized, { color: T.text }]}>{i + 1}</Text>
                                </View>
                                <Text style={[typography.body, { color: T.text, flex: 1 }]}>{step}</Text>
                            </View>
                        </View>
                    ))}
                </View>

                <Pressable
                    onPress={openNewShortcut}
                    style={({ pressed }) => [styles.button, { backgroundColor: T.accent, opacity: pressed ? 0.8 : 1 }]}
                    accessibilityRole="button"
                >
                    <Text style={[typography.headline, { color: "#FFFFFF" }]}>Create shortcut</Text>
                </Pressable>

                <Text style={[typography.footnote, { color: T.muted }, profileStyles.footnote]}>
                    Then say “Hey Siri, add a cost”. Siri asks what you spent and shows the cost, ready to add. OzSave stays
                    closed.
                </Text>
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    intro: { paddingHorizontal: 4, paddingTop: 8 },
    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, minHeight: 50 },
    stepDot: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
    button: { marginTop: 12, borderRadius: 14, paddingVertical: 15, alignItems: "center", justifyContent: "center", minHeight: 52 },
});
