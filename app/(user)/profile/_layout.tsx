// app/(user)/profile/_layout.tsx
//
// The Profile tab is its own small stack, so pages opened from Profile (Users and invites) slide in
// on top of it while the tab bar stays visible underneath, like any iOS app.
import React from "react";
import { Stack } from "expo-router";

export default function ProfileStackLayout() {
    return <Stack screenOptions={{ headerShown: false }} />;
}
