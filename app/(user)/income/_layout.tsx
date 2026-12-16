// app/(user)/income/_layout.tsx
//
// The Income tab is its own small stack, like Profile: "All income" slides in on top of it while the tab bar
// stays visible underneath, with a back button to Income. Swipe back works too.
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
                <Stack.Screen name="all" options={{ gestureEnabled: true, fullScreenGestureEnabled: true }} />
            </Stack>
        </View>
    );
}
