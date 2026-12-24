// A "Done" button that sits just above the number keypad, as in Apple's own apps. The number keypad has
// no return key, so without this the only way to put it away is to tap somewhere else.
//
// Put <KeyboardDoneBar id="done-bar-…" /> once in a screen or sheet, and give its number fields the same
// inputAccessoryViewID. Each sheet needs its own id: iOS keeps one bar per id, so a shared id would vanish
// for every sheet as soon as any one of them closed. iOS only (Android's number pad has its own Done key).
import React from "react";
import { InputAccessoryView, Keyboard, Platform, Pressable, StyleSheet, Text, View, useColorScheme } from "react-native";

import { GlassView } from "./Glass";
import { accentColor } from "../theme/accent";
import { useTheme } from "../context/ThemeContext";

export function KeyboardDoneBar({ id }: { id: string }) {
    const { resolvedTheme } = useTheme();
    const system = useColorScheme();
    const isDark = (resolvedTheme ?? system) === "dark";
    if (Platform.OS !== "ios") return null;
    return (
        <InputAccessoryView nativeID={id} backgroundColor="transparent">
            <View style={styles.bar}>
                <Pressable onPress={() => Keyboard.dismiss()} hitSlop={8} accessibilityRole="button" accessibilityLabel="Done">
                    {({ pressed }) => (
                        <GlassView isInteractive colorScheme={isDark ? "dark" : "light"} style={[styles.pill, { opacity: pressed ? 0.7 : 1 }]}>
                            <Text style={[styles.label, { color: accentColor(isDark) }]}>Done</Text>
                        </GlassView>
                    )}
                </Pressable>
            </View>
        </InputAccessoryView>
    );
}

const styles = StyleSheet.create({
    bar: { flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: 12, paddingVertical: 6 },
    pill: { height: 40, paddingHorizontal: 18, borderRadius: 20, alignItems: "center", justifyContent: "center", overflow: "hidden" },
    label: { fontSize: 17, fontWeight: "600" },
});
