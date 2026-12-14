// src/modules/admin/AdminUsersScreen.tsx
//
// Manage members (house admin only), in the same iOS grouped style as Profile and the forms:
// MEMBERS, who's in the house now; tap someone else for Make admin / Remove from house.
// New people join with the house code (shown in Profile), not by email invite.
// The native header above this screen (app/(admin)/users.tsx) gives the "‹ Profile" back button.
import React, { useMemo, useState } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView, RefreshControl, ActivityIndicator, Alert, ActionSheetIOS, Platform } from "react-native";
import { router } from "expo-router";
import Toast from "react-native-toast-message";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

import { useTheme } from "@/src/context/ThemeContext";
import { useAuth } from "@/src/context/AuthContext";
import { typography } from "@/src/theme/typography";
import { SectionHeader, Separator, useTokens, type Tokens } from "@/src/modules/cost/AddCostModal";
import { queryClient } from "../../lib/queryClient";
import { AdminApi, type RemoveCheck } from "./api";
import { LeaveChecklistModal } from "../user/LeaveChecklistModal";

type Member = { _id: string; name?: string; email?: string };

function initials(name?: string) {
    const s = (name ?? "").trim();
    if (!s) return "?";
    return s
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase())
        .join("");
}

function Avatar({ name, T, strong }: { name?: string; T: Tokens; strong?: boolean }) {
    return (
        <View style={[styles.avatar, { backgroundColor: strong ? T.accentAvatar : T.chip }]}>
            <Text style={{ color: strong ? T.accent : T.muted, fontWeight: "700", fontSize: 12 }}>{initials(name)}</Text>
        </View>
    );
}

/** Avatar, name and email, with whatever goes on the right. */
function PersonRow({
    name,
    email,
    T,
    strong,
    suffix,
    right,
    onPress,
}: {
    name?: string;
    email?: string;
    T: Tokens;
    strong?: boolean;
    suffix?: string;
    right?: React.ReactNode;
    onPress?: () => void;
}) {
    return (
        <Pressable
            onPress={onPress}
            disabled={!onPress}
            style={({ pressed }) => [styles.personRow, { backgroundColor: pressed ? T.chip : "transparent" }]}
            accessibilityRole={onPress ? "button" : undefined}
        >
            <Avatar name={name} T={T} strong={strong} />
            <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[typography.body, { color: T.text }]} numberOfLines={1}>
                    {name || "Unnamed"}
                    {suffix ? <Text style={{ color: T.muted }}>{suffix}</Text> : null}
                </Text>
                {email ? (
                    <Text style={[typography.footnote, { color: T.muted, marginTop: 1 }]} numberOfLines={1}>
                        {email}
                    </Text>
                ) : null}
            </View>
            {right}
        </Pressable>
    );
}

function Pill({ label, T, tone, icon }: { label: string; T: Tokens; tone: "muted" | "accent"; icon?: keyof typeof Ionicons.glyphMap }) {
    const color = tone === "accent" ? T.accent : T.muted;
    return (
        <View style={[styles.pill, { backgroundColor: tone === "accent" ? T.accentSoft : T.chip }]}>
            {icon ? <Ionicons name={icon} size={12} color={color} /> : null}
            <Text style={[typography.caption1, { color, fontWeight: "600" }]}>{label}</Text>
        </View>
    );
}

/** A grouped card of rows with hairlines between them. */
function Card({ T, children }: { T: Tokens; children: React.ReactNode[] }) {
    return (
        <View style={[styles.card, { backgroundColor: T.card }]}>
            {children.map((child, i) => (
                <View key={i}>
                    {i > 0 ? <Separator T={T} inset={64} /> : null}
                    {child}
                </View>
            ))}
        </View>
    );
}

export default function AdminUsersScreen() {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const insets = useSafeAreaInsets();
    const { user, refreshUser } = useAuth();

    const [pullRefreshing, setPullRefreshing] = useState(false);
    const [busyId, setBusyId] = useState<string | null>(null);
    const [removeCheck, setRemoveCheck] = useState<{ name: string; check: RemoveCheck } | null>(null);

    const me = (user as any)?._id as string | undefined;
    const house = (user as any)?.house as { name?: string; admin?: string | { _id: string }; members?: Member[] } | null | undefined;
    const adminId = house?.admin ? String(typeof house.admin === "object" ? house.admin._id : house.admin) : undefined;

    const members = useMemo(() => {
        const rank = (m: Member) => (String(m._id) === String(me) ? 0 : String(m._id) === adminId ? 1 : 2);
        return [...(house?.members ?? [])].sort((a, b) => rank(a) - rank(b) || (a.name ?? "").localeCompare(b.name ?? ""));
    }, [house?.members, me, adminId]);

    async function onRefresh() {
        setPullRefreshing(true);
        try {
            await refreshUser();
        } finally {
            setPullRefreshing(false);
        }
    }

    function openMemberMenu(m: Member) {
        const name = m.name || "this member";
        if (Platform.OS === "ios") {
            ActionSheetIOS.showActionSheetWithOptions(
                { title: name, message: m.email, options: ["Make admin", "Remove from house", "Cancel"], destructiveButtonIndex: 1, cancelButtonIndex: 2 },
                (i) => {
                    if (i === 0) confirmMakeAdmin(m);
                    if (i === 1) confirmRemove(m);
                }
            );
        } else {
            Alert.alert(name, m.email, [
                { text: "Cancel", style: "cancel" },
                { text: "Make admin", onPress: () => confirmMakeAdmin(m) },
                { text: "Remove from house", style: "destructive", onPress: () => confirmRemove(m) },
            ]);
        }
    }

    async function confirmRemove(m: Member) {
        const name = m.name || "this member";
        // Ask the server for everything still to do, so it's one list instead of one refusal at a time
        setBusyId(m._id);
        let check: RemoveCheck;
        try {
            check = await AdminApi.removeCheck(m._id);
        } catch (err: any) {
            Alert.alert("Couldn't check", err?.response?.data?.message || err?.message || "Please try again.");
            return;
        } finally {
            setBusyId(null);
        }
        if (!check.canRemove) {
            setRemoveCheck({ name, check });
            return;
        }
        Alert.alert(
            `Remove ${name} from the house?`,
            `${name} will lose access to this house's costs, bills and balances. They can ask to join again with the house code.` +
                (check.billsGoing.length ? `\n\nBills they pay go with them:\n${check.billsGoing.map((b) => `• ${b}`).join("\n")}` : ""),
            [
                { text: "Cancel", style: "cancel" },
                { text: "Remove", style: "destructive", onPress: () => removeMember(m) },
            ]
        );
    }

    async function removeMember(m: Member) {
        setBusyId(m._id);
        try {
            await AdminApi.removeMember(m._id);
            // Members come from your profile, so reload it to drop them from the list
            await refreshUser().catch(() => {});
            // Their bills may have been deleted and splits changed: every screen (dashboard, bills, costs)
            // reloads next time it shows, instead of showing what it saved before
            queryClient.invalidateQueries();
            Toast.show({ type: "success", text1: `${m.name || "They"} was removed from the house`, position: "top" });
        } catch (err: any) {
            // Otherwise the server says why (money still to settle), so show it in full
            Alert.alert(
                `Can't remove ${m.name || "them"} yet`,
                err?.response?.data?.message || err?.message || "Please try again."
            );
        } finally {
            setBusyId(null);
        }
    }

    function confirmMakeAdmin(m: Member) {
        const name = m.name || "this member";
        Alert.alert(
            `Make ${name} the admin?`,
            `A house has one admin. ${name} will take over approving new people and managing the house, and you'll become a regular member. Only ${name} can make you admin again.`,
            [
                { text: "Cancel", style: "cancel" },
                { text: "Make admin", style: "destructive", onPress: () => makeAdmin(m) },
            ]
        );
    }

    async function makeAdmin(m: Member) {
        setBusyId(m._id);
        try {
            await AdminApi.handoverControl(m._id);
            // You're not the admin any more: reload your profile (roles, badges) and leave this admin-only page
            await refreshUser().catch(() => {});
            Toast.show({ type: "success", text1: `${m.name || "They"} is now the admin`, text2: "You're a regular member of the house.", position: "top" });
            router.back();
        } catch (err: any) {
            Toast.show({
                type: "error",
                text1: "Couldn't change the admin",
                text2: err?.response?.data?.message || err?.message || "Please try again.",
                position: "top",
            });
        } finally {
            setBusyId(null);
        }
    }

    return (
        <ScrollView
            style={{ flex: 1, backgroundColor: T.page }}
            contentInsetAdjustmentBehavior="never"
            contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: insets.bottom + 110, gap: 8 }}
            refreshControl={<RefreshControl refreshing={pullRefreshing} onRefresh={onRefresh} tintColor={T.muted} />}
        >
            <>
                    {/* Members */}
                    <SectionHeader title={`MEMBERS · ${members.length}`} T={T} />
                    <Card T={T}>
                        {members.map((m) => {
                            const isMe = String(m._id) === String(me);
                            const isHouseAdmin = String(m._id) === adminId;
                            return (
                                <PersonRow
                                    key={m._id}
                                    name={m.name}
                                    email={m.email}
                                    T={T}
                                    strong={isMe}
                                    suffix={isMe ? " (you)" : undefined}
                                    onPress={isMe || isHouseAdmin || busyId ? undefined : () => openMemberMenu(m)}
                                    right={
                                        busyId === m._id ? (
                                            <ActivityIndicator size="small" color={T.muted} />
                                        ) : isHouseAdmin ? (
                                            <Pill label="Admin" tone="muted" T={T} />
                                        ) : isMe ? null : (
                                            <Ionicons name="ellipsis-horizontal-circle" size={22} color={T.placeholder} />
                                        )
                                    }
                                />
                            );
                        })}
                    </Card>
                    {members.length > 1 ? (
                        <Text style={[typography.footnote, styles.hint, { color: T.muted }]}>Tap a member to make them the admin or remove them.</Text>
                    ) : null}

            </>
            <LeaveChecklistModal
                open={!!removeCheck}
                onClose={() => setRemoveCheck(null)}
                check={removeCheck?.check ?? null}
                title={`Before you can remove ${removeCheck?.name ?? "them"}`}
                retry="Remove from house"
                noAction={["settle"]}
            />
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    card: { borderRadius: 14, overflow: "hidden" },
    personRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10, minHeight: 58 },
    avatar: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
    pill: { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
    hint: { paddingHorizontal: 16, marginTop: 2 },
    empty: { alignItems: "center", paddingVertical: 22, paddingHorizontal: 24 },
});
