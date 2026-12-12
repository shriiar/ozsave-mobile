// Top of the dashboard when you're not in a house. Costs and income work on your own; this says how to
// split costs with others: accept an invite (shown here when there is one) or start your own house.
import React, { useMemo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../../../context/ThemeContext";
import { useAuth } from "../../../../context/AuthContext";
import { typography } from "../../../../theme/typography";
import { accentColor } from "../../../../theme/accent";
import { useHouseInvitations } from "../../../user/hooks/useHouseInvitations";
import CreateHouseModal from "../CreateHouseModal";

export function JoinHouseCard() {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const { refreshUser } = useAuth();
    const [showCreate, setShowCreate] = useState(false);
    const { invitations, acceptInvitation, declineInvitation, accepting, declining } = useHouseInvitations({
        onAccepted: refreshUser,
    });
    const busy = accepting || declining;

    function confirmJoin(id: string, name: string) {
        Alert.alert(`Join ${name}?`, "Your own costs, bills and income stay yours. You'll be able to split new costs and bills with the house.", [
            { text: "Cancel", style: "cancel" },
            { text: "Join", style: "default", onPress: () => acceptInvitation(id) },
        ]);
    }

    function confirmDecline(id: string, name: string) {
        Alert.alert(`Decline ${name}'s invite?`, "They'll need to invite you again if you change your mind.", [
            { text: "Cancel", style: "cancel" },
            { text: "Decline", style: "destructive", onPress: () => declineInvitation(id) },
        ]);
    }

    const T = useMemo(
        () => ({
            card: isDark ? "#1C1C1E" : "#FFFFFF",
            text: isDark ? "#FFFFFF" : "#000000",
            muted: isDark ? "rgba(235,235,245,0.6)" : "rgba(60,60,67,0.6)",
            sep: isDark ? "rgba(84,84,88,0.6)" : "rgba(60,60,67,0.18)",
            accent: accentColor(isDark),
            soft: isDark ? "rgba(118,118,128,0.24)" : "rgba(118,118,128,0.12)",
        }),
        [isDark]
    );

    return (
        <View style={[styles.card, { backgroundColor: T.card }]}>
            <View style={styles.head}>
                <Ionicons name="people-outline" size={20} color={T.accent} />
                <View style={{ flex: 1 }}>
                    <Text style={[typography.subheadlineEmphasized, { color: T.text }]}>Split costs with others</Text>
                    <Text style={[typography.footnote, { color: T.muted, marginTop: 2 }]}>
                        Your costs and income here are just yours. To share costs, ask a house admin to invite you,
                        or start your own house.
                    </Text>
                </View>
            </View>

            {invitations.map((h) => (
                <View key={h._id}>
                    <View style={[styles.sep, { backgroundColor: T.sep }]} />
                    <View style={styles.inviteRow}>
                        <Text style={[typography.subheadline, { color: T.text, flex: 1 }]} numberOfLines={1}>
                            <Text style={{ fontWeight: "600" }}>{h.name}</Text> invited you
                        </Text>
                        <Pressable
                            disabled={busy}
                            onPress={() => confirmDecline(h._id, h.name)}
                            hitSlop={6}
                            style={({ pressed }) => [styles.pill, { backgroundColor: T.soft, opacity: pressed || busy ? 0.6 : 1 }]}
                        >
                            <Text style={[typography.footnoteEmphasized, { color: T.text }]}>Decline</Text>
                        </Pressable>
                        <Pressable
                            disabled={busy}
                            onPress={() => confirmJoin(h._id, h.name)}
                            hitSlop={6}
                            style={({ pressed }) => [styles.pill, { backgroundColor: T.accent, opacity: pressed || busy ? 0.6 : 1 }]}
                        >
                            {accepting ? (
                                <ActivityIndicator size="small" color="#fff" />
                            ) : (
                                <Text style={[typography.footnoteEmphasized, { color: "#fff" }]}>Join</Text>
                            )}
                        </Pressable>
                    </View>
                </View>
            ))}

            <View style={[styles.sep, { backgroundColor: T.sep }]} />
            <Pressable
                disabled={busy}
                onPress={() => setShowCreate(true)}
                style={({ pressed }) => [styles.action, { opacity: pressed ? 0.6 : 1 }]}
            >
                <Text style={[typography.subheadline, { color: T.accent, flex: 1 }]}>Create a house</Text>
                <Ionicons name="chevron-forward" size={16} color={T.muted} />
            </Pressable>

            <CreateHouseModal open={showCreate} onClose={() => setShowCreate(false)} />
        </View>
    );
}

const styles = StyleSheet.create({
    card: { borderRadius: 16, paddingHorizontal: 16, overflow: "hidden" },
    head: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 14 },
    sep: { height: StyleSheet.hairlineWidth },
    inviteRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 10 },
    pill: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, minWidth: 64, alignItems: "center" },
    action: { flexDirection: "row", alignItems: "center", paddingVertical: 12 },
});
