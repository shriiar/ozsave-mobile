// src/components/StatusPill.tsx
// The small floating pill with a spinner that sits just under a screen's header while something is
// on its way: "Loading last week…" on the dashboard, "Deleting Groceries…" on the lists.
// Place it inside the screen's root view; it doesn't take touches, so the page stays usable.
import React from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import Reanimated, { FadeIn, FadeOut } from "react-native-reanimated";
import { typography } from "../theme/typography";
import { Ionicons } from "./Icon";

type Props = {
    text: string;
    isDark: boolean;
    /** Distance from the top of the screen: the header's height plus its gap. */
    top: number;
    /** No internet: a cloud with a line through it instead of the spinner ("No internet: 2 waiting to send") */
    offline?: boolean;
};

export function StatusPill({ text, isDark, top, offline }: Props) {
    return (
        <Reanimated.View
            entering={FadeIn.duration(160)}
            exiting={FadeOut.duration(160)}
            pointerEvents="none"
            style={[styles.wrap, { top }]}
        >
            <View
                style={[styles.pill, { backgroundColor: isDark ? "rgba(44,44,46,0.96)" : "rgba(255,255,255,0.97)" }]}
                accessibilityLiveRegion="polite"
                accessibilityLabel={text}
            >
                {offline ? (
                    <Ionicons name="cloud-offline-outline" size={17} color={isDark ? "#FFFFFF" : "rgba(15,23,42,0.85)"} />
                ) : (
                    <ActivityIndicator size="small" color={isDark ? "#FFFFFF" : "rgba(15,23,42,0.85)"} />
                )}
                <Text style={[typography.footnoteEmphasized, { color: isDark ? "#FFFFFF" : "#000000" }]} numberOfLines={1}>
                    {text}
                </Text>
            </View>
        </Reanimated.View>
    );
}

const styles = StyleSheet.create({
    wrap: { position: "absolute", left: 0, right: 0, alignItems: "center", paddingTop: 6, zIndex: 15 },
    pill: {
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        maxWidth: "80%",
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: 999,
        shadowColor: "#000",
        shadowOpacity: 0.12,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
        elevation: 4,
    },
});
