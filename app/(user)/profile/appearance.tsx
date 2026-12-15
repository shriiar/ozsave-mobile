// app/(user)/profile/appearance.tsx
//
// Appearance, opened from Profile: Light, Dark, or Automatic (follows the iPhone).
import React from "react";
import { View, ScrollView } from "react-native";

import { useTheme } from "../../../src/context/ThemeContext";
import { AppearancePicker } from "../../../src/components/AppearancePicker";
import { useTokens } from "../../../src/modules/cost/AddCostModal";
import { ProfileSubpageHeader } from "../../../src/modules/profile/ProfileUI";

export default function AppearanceScreen() {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);

    return (
        <View style={{ flex: 1, backgroundColor: T.page }}>
            <ProfileSubpageHeader title="Appearance" isDark={isDark} />
            <ScrollView contentInsetAdjustmentBehavior="never" style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, gap: 12 }}>
                <AppearancePicker />
            </ScrollView>
        </View>
    );
}
