// app/(user)/profile/users.tsx
//
// Users and invites, opened from Profile (house admin only; AppTabsLayout sends anyone else back).
// It lives in the Profile tab's stack, so the tab bar stays visible, and it gets the native iOS header:
// a "‹ Profile" back button, swipe-back, and a slide in from the right.
import React from "react";
import { Stack } from "expo-router";
import AdminUsersScreen from "@/src/modules/admin/AdminUsersScreen";
import { useTheme } from "@/src/context/ThemeContext";

export default function AdminUsersPage() {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";

    return (
        <>
            <Stack.Screen
                options={{
                    headerShown: true,
                    title: "Users and invites",
                    headerBackTitle: "Profile",
                    headerTintColor: isDark ? "#E0861C" : "#FF9500",
                    headerTitleStyle: { color: isDark ? "#FFFFFF" : "#000000" },
                    headerStyle: { backgroundColor: isDark ? "#000000" : "#F2F2F7" },
                    headerShadowVisible: false,
                    animation: "slide_from_right",
                    gestureEnabled: true,
                    fullScreenGestureEnabled: true,
                }}
            />
            <AdminUsersScreen />
        </>
    );
}
