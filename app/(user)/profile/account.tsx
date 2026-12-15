// app/(user)/profile/account.tsx
//
// Account, opened by tapping your card on Profile: who you are, Log out, and Delete account.
// Logging out and deleting the account freeze the whole app until they're done.
import React, { useState } from "react";
import Toast from "react-native-toast-message";
import { View, Text, Image, ScrollView, ActionSheetIOS, Alert, Platform } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "../../../src/context/AuthContext";
import { useBlocking } from "../../../src/components/BlockingOverlay";
import { UserApi, type LeaveCheck } from "../../../src/modules/user/api";
import { LeaveChecklistModal } from "../../../src/modules/user/LeaveChecklistModal";
import { useTheme } from "../../../src/context/ThemeContext";
import { typography } from "../../../src/theme/typography";
import { getAppleAuthorizationCode } from "../../../src/modules/auth/apple";
import { SectionHeader, useTokens } from "../../../src/modules/cost/AddCostModal";
import { Avatar, DangerRow, ProfileSubpageHeader, profileStyles, useHouseInfo } from "../../../src/modules/profile/ProfileUI";

export default function AccountScreen() {
    const { logout } = useAuth();
    const { user, house, isAdmin, houseName } = useHouseInfo();
    const blocking = useBlocking();
    const errText = (err: any) => err?.response?.data?.message || err?.message || "Please try again.";
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const insets = useSafeAreaInsets();

    // ---- Delete account ----
    const [deletingAccount, setDeletingAccount] = useState(false);
    // "Before you can delete your account": the same checklist as leaving the house
    const [deleteCheck, setDeleteCheck] = useState<LeaveCheck | null>(null);

    async function performDeleteAccount() {
        // Apple asks you to confirm once more (its own sheet, so before the app freezes); that lets the
        // server revoke Sign in with Apple
        let appleCode: string | undefined;
        if (user?.appleLinked && Platform.OS === "ios") {
            setDeletingAccount(true);
            try {
                const code = await getAppleAuthorizationCode();
                if (!code) return; // closed Apple's sheet: nothing deleted
                appleCode = code;
            } catch (err: any) {
                Alert.alert("Couldn't delete your account", errText(err));
                return;
            } finally {
                setDeletingAccount(false);
            }
        }
        try {
            await blocking.run("Deleting your account…", async () => {
                await UserApi.deleteAccount(appleCode);
                await logout();
                router.replace("/(auth)/login" as any);
            });
            Toast.show({ type: "success", text1: "Your account was deleted", position: "top" });
        } catch (err: any) {
            blocking.closeThenAlert("Couldn't delete your account", errText(err));
        }
    }

    async function handleDeleteAccount() {
        if (deletingAccount) return;
        let check: LeaveCheck | null = null;
        if (house) {
            setDeletingAccount(true);
            try {
                check = await UserApi.leaveCheck();
            } catch (err: any) {
                Alert.alert("Couldn't check", errText(err));
                return;
            } finally {
                setDeletingAccount(false);
            }
            if (!check.canLeave) {
                setDeleteCheck(check);
                return;
            }
        }

        const parts = ["Your incomes, your own costs and bills, and your settings will be deleted, and you'll be signed out."];
        if (check?.inHouse && check.aloneAdmin) {
            parts.push(`You're the only member of ${check.houseName || houseName}, so the house and everything in it goes too.`);
        } else if (check?.inHouse) {
            parts.push(`Costs you shared in ${check.houseName || houseName} stay there with your name, so everyone's balances still add up.`);
        }
        if (check?.billsGoing?.length) {
            // The server words these for leaving ("Gym goes with you as your own bill; …"): keep the name
            const names = check.billsGoing.map((b) => b.split(" goes with you")[0]);
            parts.push(`Bills you pay for others will stop:\n${names.map((b) => `• ${b}`).join("\n")}`);
        }
        parts.push("This can't be undone.");

        Alert.alert("Delete your account?", parts.join("\n\n"), [
            { text: "Cancel", style: "cancel" },
            { text: "Delete account", style: "destructive", onPress: () => performDeleteAccount() },
        ]);
    }

    // ---- Log out ----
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
        const message = "Are you sure you want to log out?";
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
        <View style={{ flex: 1, backgroundColor: T.page }}>
            <ProfileSubpageHeader title="Account" isDark={isDark} />
            <ScrollView
                contentInsetAdjustmentBehavior="never"
                style={{ flex: 1 }}
                contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: insets.bottom + 110, gap: 12 }}
            >
                {/* You */}
                <View style={[profileStyles.card, { backgroundColor: T.card, alignItems: "center", paddingVertical: 22, paddingHorizontal: 16 }]}>
                    {user.imageUrl ? (
                        <Image source={{ uri: user.imageUrl }} style={[profileStyles.photo, { width: 76, height: 76, borderRadius: 38 }]} />
                    ) : (
                        <Avatar name={user.name} size={76} T={T} strong />
                    )}
                    <Text style={[typography.title2, { color: T.text, fontWeight: "600", marginTop: 10 }]} numberOfLines={1}>
                        {user.name}
                    </Text>
                    <Text style={[typography.subheadline, { color: T.muted, marginTop: 2 }]} numberOfLines={1}>
                        {user.email}
                    </Text>
                    {isAdmin && house ? (
                        <View style={[profileStyles.rolePill, { backgroundColor: T.accentSoft, alignSelf: "center", marginTop: 8 }]}>
                            <Ionicons name="shield-checkmark" size={11} color={T.accent} />
                            <Text style={[typography.caption1, { color: T.accent, fontWeight: "600" }]}>Admin of {houseName}</Text>
                        </View>
                    ) : null}
                </View>

                <View style={[profileStyles.card, { backgroundColor: T.card, marginTop: 12 }]}>
                    <DangerRow label="Log out" onPress={handleLogout} T={T} />
                </View>

                <SectionHeader title="DELETE ACCOUNT" T={T} />
                <View style={[profileStyles.card, { backgroundColor: T.card }]}>
                    <DangerRow label="Delete account" busyLabel="Checking…" busy={deletingAccount} onPress={handleDeleteAccount} T={T} />
                </View>
                <Text style={[typography.footnote, { color: T.muted }, profileStyles.footnote]}>
                    Deletes your incomes, your own costs and bills, and your settings. This can't be undone.
                </Text>
            </ScrollView>

            <LeaveChecklistModal
                open={!!deleteCheck}
                onClose={() => setDeleteCheck(null)}
                check={deleteCheck}
                title="Before you can delete your account"
                retry="Delete account"
            />
        </View>
    );
}
