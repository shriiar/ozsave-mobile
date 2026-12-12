// src/modules/admin/AdminUsersScreen.tsx
//
// Users and invites (house admin only), in the same iOS grouped style as Profile and the forms.
// One page instead of Search/Invites tabs:
//   search field → while typing, RESULTS replace everything below (Invite / Invited / In a house)
//   otherwise    → MEMBERS (who's in the house now; tap someone else for Make admin / Remove from house)
//                  and PENDING INVITES (with Cancel)
// The native header above this screen (app/(admin)/users.tsx) gives the "‹ Profile" back button.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView, RefreshControl, TextInput, ActivityIndicator, Alert, ActionSheetIOS, Platform } from "react-native";
import { router } from "expo-router";
import Toast from "react-native-toast-message";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

import { useTheme } from "@/src/context/ThemeContext";
import { useAuth } from "@/src/context/AuthContext";
import { typography } from "@/src/theme/typography";
import { SectionHeader, Separator, useTokens, type Tokens } from "@/src/modules/cost/AddCostModal";
import { useAdminUsers } from "./hooks/useAdminUsers";
import { queryClient } from "../../lib/queryClient";
import { AdminApi, type AdminSearchUser } from "./api";

type Member = { _id: string; name?: string; email?: string };

const MIN_SEARCH = 2;
const SEARCH_DELAY_MS = 350;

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

    const { search, setSearch, searchResults, invitedUsers, searching, loadingInvites, error, clearError, invite, removeInvite, refresh, searchNow } = useAdminUsers();

    const [pullRefreshing, setPullRefreshing] = useState(false);
    const [busyId, setBusyId] = useState<string | null>(null);
    const inputRef = useRef<TextInput>(null);

    const term = search.trim();
    const isSearching = term.length > 0;

    // Search as you type, a moment after the last keystroke
    useEffect(() => {
        const t = setTimeout(() => {
            searchNow();
        }, SEARCH_DELAY_MS);
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [term]);

    // Failures (loading invites, inviting, cancelling) come through the hook's error
    useEffect(() => {
        if (!error) return;
        Toast.show({ type: "error", text1: "Something went wrong", text2: error, position: "top" });
        clearError();
    }, [error, clearError]);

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
            await Promise.all([refreshUser(), refresh()]);
        } finally {
            setPullRefreshing(false);
        }
    }

    async function sendInvite(u: AdminSearchUser) {
        setBusyId(u._id);
        try {
            await invite(u._id);
            Toast.show({ type: "success", text1: "Invite sent", text2: `${u.name} can join from their invitations.`, position: "top" });
        } catch {
            // The hook already reports it through `error`
        } finally {
            setBusyId(null);
        }
    }

    function confirmCancel(u: AdminSearchUser) {
        Alert.alert(`Cancel invite to ${u.name}?`, "They won't be able to join with this invite any more. You can invite them again later.", [
            { text: "Keep invite", style: "cancel" },
            {
                text: "Cancel invite",
                style: "destructive",
                onPress: async () => {
                    setBusyId(u._id);
                    try {
                        await removeInvite(u._id);
                        Toast.show({ type: "success", text1: "Invite cancelled", position: "top" });
                    } catch {
                        // Reported through `error`
                    } finally {
                        setBusyId(null);
                    }
                },
            },
        ]);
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

    function confirmRemove(m: Member) {
        const name = m.name || "this member";
        Alert.alert(
            `Remove ${name} from the house?`,
            `${name} will lose access to this house's costs, bills and balances. You can invite them back later.`,
            [
                { text: "Cancel", style: "cancel" },
                { text: "Remove", style: "destructive", onPress: () => removeMember(m) },
            ]
        );
    }

    async function removeMember(m: Member, confirmBills = false) {
        setBusyId(m._id);
        try {
            await AdminApi.removeMember(m._id, confirmBills);
            // Members come from your profile, so reload it to drop them from the list
            await refreshUser().catch(() => {});
            // Their bills may have been deleted and splits changed: every screen (dashboard, bills, costs)
            // reloads next time it shows, instead of showing what it saved before
            queryClient.invalidateQueries();
            Toast.show({ type: "success", text1: `${m.name || "They"} was removed from the house`, position: "top" });
        } catch (err: any) {
            // 409: they pay for bills shared with others. Ask, and on yes remove them; each bill moves to its next sharer
            if (err?.response?.status === 409) {
                Alert.alert("Their bills will move to someone else", err?.response?.data?.message || "", [
                    { text: "Cancel", style: "cancel" },
                    { text: "Move bills and remove", style: "destructive", onPress: () => removeMember(m, true) },
                ]);
                return;
            }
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
            `A house has one admin. ${name} will take over inviting people and managing the house, and you'll become a regular member. Only ${name} can make you admin again.`,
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

    function resultAction(u: AdminSearchUser) {
        if (busyId === u._id) return <ActivityIndicator size="small" color={T.muted} />;
        if (u.invited) return <Pill label="Invited" icon="checkmark" tone="muted" T={T} />;
        if (u.house) return <Pill label="In a house" tone="muted" T={T} />;
        return (
            <Pressable
                onPress={() => sendInvite(u)}
                hitSlop={8}
                style={({ pressed }) => [styles.inviteBtn, { backgroundColor: T.accent, opacity: pressed ? 0.75 : 1 }]}
                accessibilityRole="button"
                accessibilityLabel={`Invite ${u.name}`}
            >
                <Text style={[typography.subheadline, { color: "#FFFFFF", fontWeight: "600" }]}>Invite</Text>
            </Pressable>
        );
    }

    return (
        <ScrollView
            style={{ flex: 1, backgroundColor: T.page }}
            contentInsetAdjustmentBehavior="never"
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: insets.bottom + 110, gap: 8 }}
            refreshControl={<RefreshControl refreshing={pullRefreshing} onRefresh={onRefresh} tintColor={T.muted} />}
        >
            {/* Search */}
            <Pressable onPress={() => inputRef.current?.focus()} style={[styles.searchBar, { backgroundColor: isDark ? "rgba(118,118,128,0.24)" : "rgba(118,118,128,0.12)" }]}>
                <Ionicons name="search" size={17} color={T.muted} />
                <TextInput
                    ref={inputRef}
                    value={search}
                    onChangeText={setSearch}
                    placeholder="Find people by name or email"
                    placeholderTextColor={T.muted}
                    style={[typography.body, styles.searchInput, { color: T.text }]}
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="search"
                    onSubmitEditing={() => searchNow()}
                />
                {searching ? <ActivityIndicator size="small" color={T.muted} /> : null}
                {search.length > 0 && !searching ? (
                    <Pressable onPress={() => setSearch("")} hitSlop={10} accessibilityLabel="Clear search">
                        <Ionicons name="close-circle" size={17} color={T.muted} />
                    </Pressable>
                ) : null}
            </Pressable>

            {isSearching ? (
                <>
                    <SectionHeader title="RESULTS" T={T} />
                    {term.length < MIN_SEARCH ? (
                        <Text style={[typography.footnote, styles.hint, { color: T.muted }]}>Keep typing, at least {MIN_SEARCH} letters.</Text>
                    ) : searchResults.length > 0 ? (
                        <>
                            <Card T={T}>
                                {searchResults.map((u) => (
                                    <PersonRow key={u._id} name={u.name} email={u.email} T={T} right={resultAction(u)} />
                                ))}
                            </Card>
                            <Text style={[typography.footnote, styles.hint, { color: T.muted }]}>
                                People already in another house can't be invited until they leave it. Anyone you've already invited is under Pending invites.
                            </Text>
                        </>
                    ) : searching ? null : (
                        <View style={[styles.card, styles.empty, { backgroundColor: T.card }]}>
                            <Ionicons name="person-outline" size={24} color={T.muted} />
                            <Text style={[typography.headline, { color: T.text, marginTop: 8 }]}>No one found</Text>
                            <Text style={[typography.footnote, { color: T.muted, textAlign: "center", marginTop: 4 }]}>
                                Check the spelling, or try their email. They need an OzSave account first.
                            </Text>
                        </View>
                    )}
                </>
            ) : (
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

                    {/* Pending invites */}
                    <SectionHeader title={invitedUsers.length ? `PENDING INVITES · ${invitedUsers.length}` : "PENDING INVITES"} T={T} />
                    {loadingInvites && invitedUsers.length === 0 ? (
                        <View style={[styles.card, styles.loading, { backgroundColor: T.card }]}>
                            <ActivityIndicator size="small" color={T.muted} />
                        </View>
                    ) : invitedUsers.length > 0 ? (
                        <Card T={T}>
                            {invitedUsers.map((u) => (
                                <PersonRow
                                    key={u._id}
                                    name={u.name}
                                    email={u.email}
                                    T={T}
                                    right={
                                        busyId === u._id ? (
                                            <ActivityIndicator size="small" color={T.muted} />
                                        ) : (
                                            <Pressable onPress={() => confirmCancel(u)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Cancel invite to ${u.name}`}>
                                                <Text style={[typography.subheadline, { color: T.danger }]}>Cancel</Text>
                                            </Pressable>
                                        )
                                    }
                                />
                            ))}
                        </Card>
                    ) : (
                        <View style={[styles.card, styles.empty, { backgroundColor: T.card }]}>
                            <Ionicons name="mail-outline" size={24} color={T.muted} />
                            <Text style={[typography.headline, { color: T.text, marginTop: 8 }]}>No pending invites</Text>
                            <Text style={[typography.footnote, { color: T.muted, textAlign: "center", marginTop: 4 }]}>
                                Search above to invite someone. They'll see the invite in the app and can join from there.
                            </Text>
                        </View>
                    )}
                </>
            )}
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    searchBar: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 12, paddingHorizontal: 12, height: 42, marginBottom: 4 },
    searchInput: { flex: 1, paddingVertical: 0 },
    card: { borderRadius: 14, overflow: "hidden" },
    personRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10, minHeight: 58 },
    avatar: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
    pill: { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
    inviteBtn: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999 },
    hint: { paddingHorizontal: 16, marginTop: 2 },
    empty: { alignItems: "center", paddingVertical: 22, paddingHorizontal: 24 },
    loading: { alignItems: "center", justifyContent: "center", paddingVertical: 22 },
});
