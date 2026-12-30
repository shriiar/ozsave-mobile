// app/(user)/profile/index.tsx
//
// Profile: a short page of rows, like the iPhone's Settings. Each opens its own page:
//   your card → Account (Delete account) · HOUSE → House (code, members, requests, Leave house)
//   · APPEARANCE (picker) · VOICE (engine, learned words, Siri) · NOTIFICATIONS · Privacy Policy · Log out at the bottom
import React from "react";
import { View, Text, Image, Pressable, StyleSheet, ScrollView, ActionSheetIOS, Alert, Platform } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@/src/components/Icon";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { unsentWarning } from "../../../src/lib/offlineSaves";

import { useAuth } from "../../../src/context/AuthContext";
import { useBlocking } from "../../../src/components/BlockingOverlay";
import { useTheme } from "../../../src/context/ThemeContext";
import { AppearancePicker } from "../../../src/components/AppearancePicker";
import { NotificationsToggle } from "../../../src/modules/notifications/NotificationsToggle";
import { VoiceSettings } from "../../../src/modules/voice/VoiceSettings";
import { HouseApi } from "../../../src/modules/house/api";
import { JoinHouseCard } from "../../../src/modules/dashboard/components/period/JoinHouseCard";
import { typography } from "../../../src/theme/typography";
import { useSafeBottom, useSafeTop } from "../../../src/components/LargeTitleHeader";
import { useScrollToTop } from "../../../src/hooks/useScrollToTop";
import { useScreenActive } from "../../../src/hooks/useScreenActive";
import { useRemountOnThemeRefocus } from "../../../src/hooks/useRemountOnThemeRefocus";
import { openPrivacyPolicy } from "../../../src/lib/legal";
import { SectionHeader, Separator, useTokens } from "../../../src/modules/cost/AddCostModal";
import { Avatar, DangerRow, NavRow, profileStyles, useHouseInfo } from "../../../src/modules/profile/ProfileUI";

export default function ProfileScreen() {
    const { user, house, isAdmin, members } = useHouseInfo();
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    // Right from the first frame: the live insets start at 0 on the first visit, which made the title jump down
    const safeTop = useSafeTop();
    const safeBottom = useSafeBottom();
    const scrollRef = useScrollToTop<ScrollView>("/profile");
    const remountKey = useRemountOnThemeRefocus();
    const { isActiveScreen } = useScreenActive();
    const { logout } = useAuth();
    // Logging out freezes the whole app until it's done
    const blocking = useBlocking();

    // People asking to join (admin only): shown here as a count so they aren't missed
    const { data: requests = [] } = useQuery({
        queryKey: ["houseJoinRequests"],
        queryFn: () => HouseApi.requests(),
        enabled: !!house && isAdmin,
        refetchInterval: isActiveScreen ? 30_000 : false,
        refetchIntervalInBackground: false,
    });

    const queryClient = useQueryClient();
    async function performLogout() {
        try {
            await blocking.run("Logging out…", async () => {
                try {
                    await logout();
                } finally {
                    router.replace("/(auth)/login" as any);
                }
            });
        } catch {
            // Signed out on this phone either way
        }
    }

    function handleLogout() {
        const title = "Log out";
        // Things added with no internet and not sent yet would be lost
        const message = unsentWarning(queryClient) ?? "Are you sure you want to log out?";
        if (Platform.OS === "ios") {
            ActionSheetIOS.showActionSheetWithOptions(
                { title, message, options: ["Log out", "Cancel"], destructiveButtonIndex: 0, cancelButtonIndex: 1 },
                (i) => {
                    if (i === 0) performLogout();
                }
            );
        } else {
            Alert.alert(title, message, [
                { text: "Cancel", style: "cancel" },
                { text: "Log out", style: "destructive", onPress: () => performLogout() },
            ]);
        }
    }

    if (!user) return null;

    return (
        // Wrapped in a View: the native tab bar adds its own top inset to a scroll view that is the screen's
        // first child (and ignores contentInsetAdjustmentBehavior there), doubling the status-bar space
        <View key={remountKey} style={{ flex: 1, backgroundColor: T.page }}>
            <ScrollView
                ref={scrollRef}
                // We pad for the status bar ourselves; without this iOS adds its own inset after a push/pop
                contentInsetAdjustmentBehavior="never"
                style={{ flex: 1, backgroundColor: T.page }}
                contentContainerStyle={{ paddingHorizontal: 16, paddingTop: safeTop + 12, paddingBottom: safeBottom + 110, gap: 12 }}
            >
                <Text style={[typography.largeTitle, { color: T.text, fontWeight: "700", marginBottom: 4 }]}>Profile</Text>

                {/* You → Account */}
                <Pressable
                    onPress={() => router.push("/profile/account" as any)}
                    style={({ pressed }) => [profileStyles.card, styles.meCard, { backgroundColor: pressed ? T.chip : T.card }]}
                    accessibilityRole="button"
                    accessibilityLabel={`${user.name}, ${user.email}. Account`}
                >
                    {user.imageUrl ? <Image source={{ uri: user.imageUrl }} style={profileStyles.photo} /> : <Avatar name={user.name} size={60} T={T} strong />}
                    <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={[typography.title3, { color: T.text, fontWeight: "600" }]} numberOfLines={1}>
                            {user.name}
                        </Text>
                        <Text style={[typography.subheadline, { color: T.muted, marginTop: 2 }]} numberOfLines={1}>
                            {user.email}
                        </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={T.placeholder} />
                </Pressable>

                {/* House → House page */}
                <SectionHeader title="HOUSE" T={T} />
                {house ? (
                    <View style={[profileStyles.card, { backgroundColor: T.card }]}>
                        <>
                            <NavRow
                                icon="home"
                                tint={T.accent}
                                label={house.name || "Your house"}
                                detail={`${members.length === 1 ? "1 member" : `${members.length} members`}${isAdmin ? " · you're the admin" : ""}`}
                                onPress={() => router.push("/profile/house" as any)}
                                T={T}
                            />
                            {isAdmin && requests.length > 0 ? (
                                <>
                                    <Separator T={T} inset={58} />
                                    <NavRow
                                        icon="person-add"
                                        tint="#34C759"
                                        label="Asking to join"
                                        count={requests.length}
                                        onPress={() => router.push("/profile/house" as any)}
                                        T={T}
                                    />
                                </>
                            ) : null}
                        </>
                    </View>
                ) : (
                    // Not in a house: join with a code or start one (the dashboard's card can be closed; this can't)
                    <JoinHouseCard />
                )}

                {/* Appearance */}
                <SectionHeader title="APPEARANCE" T={T} />
                <AppearancePicker />

                {/* Voice: the mic's engine and what it has learned (this phone only) */}
                <VoiceSettings userId={(user as any)?._id ?? null} T={T} />

                {/* Notifications */}
                <SectionHeader title="NOTIFICATIONS" T={T} />
                <View style={[profileStyles.card, { backgroundColor: T.card }]}>
                    <View style={styles.row}>
                        <View style={[styles.iconSquare, { backgroundColor: "#FF3B30" }]}>
                            <Ionicons name="notifications" size={15} color="#FFFFFF" />
                        </View>
                        <Text style={[typography.body, { color: T.text, flex: 1 }]}>Notifications</Text>
                        <NotificationsToggle />
                    </View>
                </View>
                <Text style={[typography.footnote, { color: T.muted }, profileStyles.footnote]}>
                    When someone adds, changes or deletes a cost or bill you're on, for payments to confirm, and for house requests.
                </Text>

                {/* Privacy policy */}
                <View style={[profileStyles.card, { backgroundColor: T.card, marginTop: 12 }]}>
                    <NavRow icon="hand-left" tint="#8E8E93" label="Privacy Policy" onPress={openPrivacyPolicy} T={T} />
                </View>

                {/* Log out: at the bottom of the page */}
                <View style={[profileStyles.card, { backgroundColor: T.card, marginTop: 12 }]}>
                    <DangerRow label="Log out" onPress={handleLogout} T={T} />
                </View>
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    meCard: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16 },
    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10, minHeight: 50 },
    iconSquare: { width: 30, height: 30, borderRadius: 7, alignItems: "center", justifyContent: "center" },
});
