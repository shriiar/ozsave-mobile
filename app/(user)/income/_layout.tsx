// app/(user)/income/_layout.tsx
//
// The Income tab's stack (one screen today; pages can slide in on top later, with the tab bar still visible).
import React from "react";
import { View } from "react-native";
import { Stack } from "expo-router";
import { useTheme } from "@/src/context/ThemeContext";

export default function IncomeStackLayout() {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    // Same page colour as the Income screen, so nothing white shows behind a page sliding away
    const page = isDark ? "#0a0a0a" : "#F2F2F7";
    return (
        <View style={{ flex: 1, backgroundColor: page }}>
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: page } }}>
                <Stack.Screen name="index" />
            </Stack>
        </View>
    );
}
