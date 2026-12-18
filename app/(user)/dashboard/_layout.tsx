// app/(user)/dashboard/_layout.tsx
//
// The Home tab is its own small stack, like Profile and Income: pages opened from the Dashboard (Goals)
// slide in on top of it (Goals, Your spending) with a "‹ Dashboard" back button, while the tab bar stays visible underneath.
// Swipe back works too.
import React from "react";
import { View } from "react-native";
import { Stack } from "expo-router";
import { useTheme } from "@/src/context/ThemeContext";

export default function DashboardStackLayout() {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    // The Dashboard's own page colour, so nothing shows behind a page sliding away
    const page = isDark ? "#0a0a0a" : "#F6F7FB";
    return (
        <View style={{ flex: 1, backgroundColor: page }}>
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: page } }}>
                <Stack.Screen name="index" />
                <Stack.Screen name="goals" options={{ gestureEnabled: true, fullScreenGestureEnabled: true }} />
                <Stack.Screen name="spending" options={{ gestureEnabled: true, fullScreenGestureEnabled: true }} />
            </Stack>
        </View>
    );
}
