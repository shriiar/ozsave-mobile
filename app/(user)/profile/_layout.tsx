// app/(user)/profile/_layout.tsx
//
// The Profile tab is its own small stack, so pages opened from Profile (Account, House) slide in
// on top of it while the tab bar stays visible underneath, like any iOS app.
//
// The sub-pages draw their own header (SubpageHeader): iOS's header bar here stayed light in dark mode, so
// its glass back button flashed light while a page slid in. The stack gets the page colour, so the
// screen's rounded corners don't show white behind them while a page slides away. Swipe back still works.
import React from "react";
import { View } from "react-native";
import { Stack } from "expo-router";
import { useTheme } from "@/src/context/ThemeContext";

export default function ProfileStackLayout() {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const page = isDark ? "#000000" : "#F2F2F7";
    return (
        <View style={{ flex: 1, backgroundColor: page }}>
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: page } }}>
                <Stack.Screen name="index" />
                <Stack.Screen name="account" options={{ gestureEnabled: true, fullScreenGestureEnabled: true }} />
                <Stack.Screen name="words" options={{ gestureEnabled: true, fullScreenGestureEnabled: true }} />
                <Stack.Screen name="siri" options={{ gestureEnabled: true, fullScreenGestureEnabled: true }} />
                <Stack.Screen name="house" options={{ gestureEnabled: true, fullScreenGestureEnabled: true }} />
            </Stack>
        </View>
    );
}
