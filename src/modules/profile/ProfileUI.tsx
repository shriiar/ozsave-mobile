// src/modules/profile/ProfileUI.tsx
//
// Pieces shared by the Profile page and the pages it opens (Account, House, Appearance):
// avatars, settings rows, the house you're in, and the pages' "‹ Profile" header.
import React, { useMemo } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@/src/components/Icon";
import { router } from "expo-router";
import { GlassView } from "../../components/Glass";
import { useSafeTop } from "../../components/LargeTitleHeader";
import { accentColor } from "../../theme/accent";

import { useAuth } from "../../context/AuthContext";
import { typography } from "../../theme/typography";
import type { Tokens } from "../cost/AddCostModal";

export type Member = { _id: string; name?: string; email?: string };

function initials(name?: string) {
    const s = (name ?? "").trim();
    if (!s) return "?";
    return s
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase())
        .join("");
}

export function Avatar({ name, size, T, strong }: { name?: string; size: number; T: Tokens; strong?: boolean }) {
    return (
        <View
            style={[
                styles.avatar,
                { width: size, height: size, borderRadius: size / 2, backgroundColor: strong ? T.accentAvatar : T.chip },
            ]}
        >
            <Text style={{ color: strong ? T.accent : T.muted, fontWeight: "700", fontSize: size * 0.36 }}>{initials(name)}</Text>
        </View>
    );
}

/** A tappable settings row: icon square, label, optional value or count, chevron. */
export function NavRow({
    icon,
    tint,
    label,
    detail,
    value,
    count,
    onPress,
    T,
}: {
    icon: keyof typeof Ionicons.glyphMap;
    tint: string;
    label: string;
    /** A second line under the label */
    detail?: string;
    value?: string;
    /** A red count bubble, e.g. requests waiting */
    count?: number;
    onPress: () => void;
    T: Tokens;
}) {
    return (
        <Pressable
            onPress={onPress}
            style={({ pressed }) => [styles.row, { backgroundColor: pressed ? T.chip : "transparent" }]}
            accessibilityRole="button"
            accessibilityLabel={[label, detail, value, count ? `${count} waiting` : undefined].filter(Boolean).join(", ")}
        >
            <View style={[styles.iconSquare, { backgroundColor: tint }]}>
                <Ionicons name={icon} size={16} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[typography.body, { color: T.text }]} numberOfLines={1}>
                    {label}
                </Text>
                {detail ? (
                    <Text style={[typography.footnote, { color: T.muted, marginTop: 1 }]} numberOfLines={1}>
                        {detail}
                    </Text>
                ) : null}
            </View>
            {value ? <Text style={[typography.body, { color: T.muted }]}>{value}</Text> : null}
            {count ? (
                <View style={[styles.count, { backgroundColor: T.danger }]}>
                    <Text style={[typography.footnote, { color: "#FFFFFF", fontWeight: "700" }]}>{count}</Text>
                </View>
            ) : null}
            <Ionicons name="chevron-forward" size={16} color={T.placeholder} />
        </Pressable>
    );
}

/** A full-width red action in its own card (Leave house, Log out, Delete account) */
export function DangerRow({ label, busyLabel, busy, onPress, T }: { label: string; busyLabel?: string; busy?: boolean; onPress: () => void; T: Tokens }) {
    return (
        <Pressable
            onPress={onPress}
            disabled={busy}
            style={({ pressed }) => [styles.danger, pressed ? { backgroundColor: T.chip } : null]}
            accessibilityRole="button"
            accessibilityLabel={label}
        >
            <Text style={[typography.body, { color: T.danger, opacity: busy ? 0.5 : 1 }]}>{busy && busyLabel ? busyLabel : label}</Text>
        </Pressable>
    );
}

/** The house you're in, its members (you first, then the admin, then by name) and whether you run it */
export function useHouseInfo() {
    const { user } = useAuth();
    const me = (user as any)?._id as string | undefined;
    const house = (user as any)?.house as
        | { _id?: string; name?: string; admin?: string | { _id: string }; members?: Member[] }
        | null
        | undefined;
    const adminId = house?.admin ? String(typeof house.admin === "object" ? house.admin._id : house.admin) : undefined;
    // The house creator is its admin; the server also gives them the admin role (which the admin screens check)
    const isAdmin = user?.role === "admin" || (!!me && adminId === String(me));

    const members = useMemo(() => {
        const list = [...(house?.members ?? [])];
        const rank = (m: Member) => (String(m._id) === String(me) ? 0 : String(m._id) === adminId ? 1 : 2);
        return list.sort((a, b) => rank(a) - rank(b) || (a.name ?? "").localeCompare(b.name ?? ""));
    }, [house?.members, me, adminId]);

    return { user, me, house, adminId, isAdmin, members, houseName: house?.name || "this house" };
}

/**
 * The header of a page opened inside a tab (Profile's Account and House, Income's All income): a glass
 * "‹ Profile" back button, the title, and an optional button on the right. Drawn here rather than by iOS
 * so the glass always matches the app's light or dark look (iOS's own bar stayed light).
 */
export function SubpageHeader({
    title,
    isDark,
    backLabel = "Profile",
    right,
}: {
    title: string;
    isDark: boolean;
    /** The page it goes back to */
    backLabel?: string;
    right?: React.ReactNode;
}) {
    const safeTop = useSafeTop();
    const accent = accentColor(isDark);
    return (
        <View style={{ paddingTop: safeTop + 4, paddingHorizontal: 16, paddingBottom: 6, flexDirection: "row", alignItems: "center", minHeight: safeTop + 54 }}>
            <Pressable onPress={() => router.back()} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Back to ${backLabel}`}>
                <GlassView isInteractive colorScheme={isDark ? "dark" : "light"} style={styles.backPill}>
                    <Ionicons name="chevron-back" size={20} color={accent} />
                    <Text style={[typography.body, { color: accent }]}>{backLabel}</Text>
                </GlassView>
            </Pressable>
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { top: safeTop + 4, bottom: 6, alignItems: "center", justifyContent: "center" }]}>
                <Text style={[typography.headline, { color: isDark ? "#FFFFFF" : "#000000" }]} numberOfLines={1} accessibilityRole="header">
                    {title}
                </Text>
            </View>
            {right ? <View style={{ marginLeft: "auto" }}>{right}</View> : null}
        </View>
    );
}

export const profileStyles = StyleSheet.create({
    card: { borderRadius: 14, overflow: "hidden" },
    photo: { width: 60, height: 60, borderRadius: 30 },
    rolePill: {
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        alignSelf: "flex-start",
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 999,
        marginTop: 6,
    },
    badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
    footnote: { paddingHorizontal: 16, marginTop: -4 },
});

const styles = StyleSheet.create({
    avatar: { alignItems: "center", justifyContent: "center" },
    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10, minHeight: 50 },
    iconSquare: { width: 30, height: 30, borderRadius: 7, alignItems: "center", justifyContent: "center" },
    count: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" },
    backPill: { flexDirection: "row", alignItems: "center", gap: 2, height: 44, paddingLeft: 10, paddingRight: 16, borderRadius: 22, overflow: "hidden" },
    danger: { paddingVertical: 13, alignItems: "center", justifyContent: "center", minHeight: 50 },
});
