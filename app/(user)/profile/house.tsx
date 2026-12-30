// app/(user)/profile/house.tsx
//
// House, opened from Profile: the house and its code, who's in it (the admin gets ··· on each member),
// people asking to join (admin only), and Leave house at the bottom.
import React, { useState } from "react";
import Toast from "react-native-toast-message";
import { View, Text, ScrollView, Alert } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@/src/components/Icon";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "../../../src/context/AuthContext";
import { useBlocking } from "../../../src/components/BlockingOverlay";
import { UserApi, type LeaveCheck } from "../../../src/modules/user/api";
import { LeaveChecklistModal, exitLoansText } from "../../../src/modules/user/LeaveChecklistModal";
import { AdminApi } from "../../../src/modules/admin/api";
import { MemberMenu, useMemberActions } from "../../../src/modules/admin/MemberMenu";
import { HouseCodeRow, JoinRequestsSection } from "../../../src/modules/house/HouseCodeSection";
import { useTheme } from "../../../src/context/ThemeContext";
import { typography } from "../../../src/theme/typography";
import { SectionHeader, Separator, useTokens } from "../../../src/modules/cost/AddCostModal";
import { Avatar, DangerRow, SubpageHeader, profileStyles, useHouseInfo } from "../../../src/modules/profile/ProfileUI";

export default function HouseScreen() {
    const { refreshUser } = useAuth();
    const { me, house, adminId, isAdmin, members, houseName } = useHouseInfo();
    const blocking = useBlocking();
    const errText = (err: any) => err?.response?.data?.message || err?.message || "Please try again.";
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const insets = useSafeAreaInsets();

    // The admin's ··· menu on each member: Make admin, Remove from house
    const memberActions = useMemberActions();

    const [leaving, setLeaving] = useState(false);
    // "Before you can leave" checklist: every step still to do, shown together
    const [leaveCheck, setLeaveCheck] = useState<LeaveCheck | null>(null);

    async function performLeave() {
        try {
            await blocking.run(`Leaving ${houseName}…`, async () => {
                await UserApi.leaveHouse();
                // Re-reading the account drops the house; the old house's saved data is cleared with it
                await refreshUser();
            });
            Toast.show({ type: "success", text1: `You left ${houseName}`, position: "top" });
            router.back();
        } catch (err: any) {
            blocking.closeThenAlert("You can't leave yet", errText(err));
        }
    }

    // The admin is alone in the house: leaving deletes it and everything in it (their account stays)
    async function performDeleteHouse() {
        try {
            await blocking.run(`Deleting ${houseName}…`, async () => {
                await AdminApi.leaveAndDeleteHouse();
                await refreshUser();
            });
            Toast.show({ type: "success", text1: `${houseName} was deleted`, position: "top" });
            router.back();
        } catch (err: any) {
            blocking.closeThenAlert("Couldn't delete the house", errText(err));
        }
    }

    async function handleLeave() {
        if (leaving) return;
        // Ask the server for everything still to do, so it's one list instead of one refusal at a time
        setLeaving(true);
        let check: LeaveCheck;
        try {
            check = await UserApi.leaveCheck();
        } catch (err: any) {
            Alert.alert("Couldn't check", errText(err));
            return;
        } finally {
            setLeaving(false);
        }
        if (!check.canLeave) {
            setLeaveCheck(check);
            return;
        }

        if (check.aloneAdmin) {
            // Alone: nobody to hand it to, so the house goes
            Alert.alert(
                `Delete ${houseName}?`,
                `You're the only member, so leaving deletes the house and everything in it: all its shared costs, bills and payments. Your account, your incomes and your own costs and bills stay. This can't be undone.`,
                [
                    { text: "Cancel", style: "cancel" },
                    { text: "Delete house and leave", style: "destructive", onPress: () => performDeleteHouse() },
                ]
            );
            return;
        }
        Alert.alert(
            `Leave ${houseName}?`,
            "You'll lose access to this house's costs, bills and balances. Your past costs stay with the house." +
                exitLoansText(check, null) +
                (check.billsGoing?.length ? `\n\nBills you pay come with you:\n${check.billsGoing.map((b) => `• ${b}`).join("\n")}` : ""),
            [
                { text: "Cancel", style: "cancel" },
                { text: "Leave", style: "destructive", onPress: () => performLeave() },
            ]
        );
    }

    return (
        <View style={{ flex: 1, backgroundColor: T.page }}>
            <SubpageHeader title="House" isDark={isDark} />
            <ScrollView
                contentInsetAdjustmentBehavior="never"
                style={{ flex: 1 }}
                contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: insets.bottom + 110, gap: 12 }}
            >
                {house ? (
                    <>
                        {/* The house and its code */}
                        <View style={[profileStyles.card, { backgroundColor: T.card }]}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12 }}>
                                <View style={{ width: 34, height: 34, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: T.accent }}>
                                    <Ionicons name="home" size={18} color="#FFFFFF" />
                                </View>
                                <View style={{ flex: 1, minWidth: 0 }}>
                                    <Text style={[typography.headline, { color: T.text }]} numberOfLines={1}>
                                        {house.name || "Your house"}
                                    </Text>
                                    <Text style={[typography.footnote, { color: T.muted, marginTop: 1 }]}>
                                        {members.length === 1 ? "1 member" : `${members.length} members`}
                                    </Text>
                                </View>
                            </View>
                            <Separator T={T} inset={16} />
                            <HouseCodeRow T={T} isAdmin={isAdmin} houseId={house._id ? String(house._id) : undefined} />
                        </View>
                        <Text style={[typography.footnote, { color: T.muted }, profileStyles.footnote]}>
                            Share the code with someone to let them ask to join.
                        </Text>

                        {/* Who's in it */}
                        <SectionHeader title="MEMBERS" T={T} />
                        <View style={[profileStyles.card, { backgroundColor: T.card }]}>
                            {members.map((m, i) => {
                                const isMe = String(m._id) === String(me);
                                const isHouseAdmin = String(m._id) === adminId;
                                return (
                                    <View key={m._id}>
                                        {i > 0 ? <Separator T={T} inset={62} /> : null}
                                        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
                                            <Avatar name={m.name} size={34} T={T} strong={isMe} />
                                            <View style={{ flex: 1, minWidth: 0 }}>
                                                <Text style={[typography.body, { color: T.text }]} numberOfLines={1}>
                                                    {m.name || "Housemate"}
                                                    {isMe ? <Text style={{ color: T.muted }}> (you)</Text> : null}
                                                </Text>
                                                {m.email ? (
                                                    <Text style={[typography.footnote, { color: T.muted, marginTop: 1 }]} numberOfLines={1}>
                                                        {m.email}
                                                    </Text>
                                                ) : null}
                                            </View>
                                            {isHouseAdmin ? (
                                                <View style={[profileStyles.badge, { backgroundColor: T.chip }]}>
                                                    <Text style={[typography.caption1, { color: T.muted, fontWeight: "600" }]}>Admin</Text>
                                                </View>
                                            ) : isAdmin && !isMe ? (
                                                <MemberMenu
                                                    member={m}
                                                    T={T}
                                                    busy={memberActions.busyId === m._id}
                                                    disabled={!!memberActions.busyId}
                                                    onMakeAdmin={() => memberActions.confirmMakeAdmin(m)}
                                                    onRemove={() => memberActions.confirmRemove(m)}
                                                />
                                            ) : null}
                                        </View>
                                    </View>
                                );
                            })}

                        </View>

                        {isAdmin && members.length > 1 ? (
                            <Text style={[typography.footnote, { color: T.muted }, profileStyles.footnote]}>
                                Tap ··· next to someone to make them the admin or remove them.
                            </Text>
                        ) : null}

                        {/* People asking to join with the code (admin only) */}
                        {isAdmin ? <JoinRequestsSection T={T} /> : null}

                        {/* Leaving: its own card, at the bottom */}
                        <View style={[profileStyles.card, { backgroundColor: T.card, marginTop: 12 }]}>
                            <DangerRow label="Leave house" busyLabel="Checking…" busy={leaving} onPress={handleLeave} T={T} />
                        </View>
                    </>
                ) : (
                    <View style={[profileStyles.card, { backgroundColor: T.card, alignItems: "center", paddingVertical: 22, paddingHorizontal: 24 }]}>
                        <Ionicons name="home-outline" size={26} color={T.muted} />
                        <Text style={[typography.headline, { color: T.text, marginTop: 8 }]}>You're not in a house</Text>
                        <Text style={[typography.footnote, { color: T.muted, textAlign: "center", marginTop: 4 }]}>
                            Ask someone in a house for its code, then paste it in Profile to ask to join.
                        </Text>
                    </View>
                )}
            </ScrollView>

            {memberActions.removeChecklist}
            <LeaveChecklistModal
                open={!!leaveCheck}
                onClose={() => setLeaveCheck(null)}
                check={leaveCheck}
                title={`Before you can leave ${leaveCheck?.houseName || houseName}`}
            />
        </View>
    );
}
