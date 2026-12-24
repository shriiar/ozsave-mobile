// Top of the dashboard (and in Profile) when you're not in a house. Costs and income work on your own; this
// says how to split costs with others: paste a house's code to ask to join, or start your own house.
// On the dashboard it has a close button; once closed it stays hidden there (Profile always has it).
// The server answers "Request sent" whether or not the code is real, so this never shows a house's name;
// a request that isn't approved within 7 days (or was declined) shows "Not approved yet".
import React, { useCallback, useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ActivityIndicator, Alert, LayoutAnimation, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@/src/components/Icon";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTheme } from "../../../../context/ThemeContext";
import { useAuth } from "../../../../context/AuthContext";
import { typography } from "../../../../theme/typography";
import { accentColor } from "../../../../theme/accent";
import { useScreenActive } from "../../../../hooks/useScreenActive";
import { HouseApi } from "../../../house/api";
import CreateHouseModal from "../CreateHouseModal";

const CODE_LENGTH = 6;
const HIDDEN_KEY = "ozsave_join_house_card_hidden";

/**
 * Whether this person closed the card on the dashboard (remembered per account, on this phone).
 * null while it's being read, so the card doesn't flash in and out.
 */
export function useJoinCardHidden() {
    const { user } = useAuth();
    const key = `${HIDDEN_KEY}:${(user as any)?._id ?? "anon"}`;
    const [hidden, setHidden] = useState<boolean | null>(null);
    useEffect(() => {
        let alive = true;
        AsyncStorage.getItem(key)
            .then((v) => alive && setHidden(v === "1"))
            .catch(() => alive && setHidden(false));
        return () => {
            alive = false;
        };
    }, [key]);
    const hide = useCallback(() => {
        // The card fades away and the cards below glide up into its place
        LayoutAnimation.configureNext(LayoutAnimation.create(320, LayoutAnimation.Types.easeInEaseOut, LayoutAnimation.Properties.opacity));
        setHidden(true);
        AsyncStorage.setItem(key, "1").catch(() => {});
    }, [key]);
    return { hidden, hide };
}
const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

export function JoinHouseCard({ onClose }: { onClose?: () => void } = {}) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const { refreshUser } = useAuth();
    const queryClient = useQueryClient();
    const { isActiveScreen } = useScreenActive();
    const [showCreate, setShowCreate] = useState(false);
    const [code, setCode] = useState("");
    const [error, setError] = useState("");

    // Your request, checked every 30s while the dashboard is on screen, so an approval shows up by itself
    const { data: request } = useQuery({
        queryKey: ["myJoinRequest"],
        queryFn: () => HouseApi.myJoinRequest(),
        refetchInterval: isActiveScreen ? 30_000 : false,
        refetchIntervalInBackground: false,
        refetchOnMount: "always",
    });
    const status = request?.status ?? "none";

    // Approved: re-read the account, which swaps this card for the house dashboard
    useEffect(() => {
        if (status === "joined") refreshUser();
    }, [status, refreshUser]);

    const send = useMutation({
        mutationFn: (c: string) => HouseApi.sendJoinRequest(c),
        onSuccess: () => {
            setCode("");
            setError("");
            queryClient.invalidateQueries({ queryKey: ["myJoinRequest"] });
        },
        onError: (err: any) => setError(err?.message || "Couldn't send the request. Try again."),
    });
    const cancel = useMutation({
        mutationFn: () => HouseApi.cancelJoinRequest(),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ["myJoinRequest"] }),
        onError: (err: any) => Alert.alert("Couldn't cancel", err?.message || "Please try again."),
    });

    const cleaned = cleanCode(code);
    const canSend = cleaned.length === CODE_LENGTH && !send.isPending;

    function confirmClose() {
        Alert.alert("Hide this?", "You can join or create a house any time in Profile.", [
            { text: "Keep it", style: "cancel" },
            { text: "Hide", onPress: onClose },
        ]);
    }

    function confirmCancel() {
        Alert.alert("Cancel your request?", "You can send a new one any time.", [
            { text: "Keep request", style: "cancel" },
            { text: "Cancel request", style: "destructive", onPress: () => cancel.mutate() },
        ]);
    }

    const T = useMemo(
        () => ({
            card: isDark ? "#1C1C1E" : "#FFFFFF",
            text: isDark ? "#FFFFFF" : "#000000",
            muted: isDark ? "rgba(235,235,245,0.6)" : "rgba(60,60,67,0.6)",
            placeholder: isDark ? "rgba(235,235,245,0.3)" : "rgba(60,60,67,0.3)",
            sep: isDark ? "rgba(84,84,88,0.6)" : "rgba(60,60,67,0.18)",
            accent: accentColor(isDark),
            soft: isDark ? "rgba(118,118,128,0.24)" : "rgba(118,118,128,0.12)",
            danger: isDark ? "#FF6961" : "#D70015",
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
                        Your costs and income here are just yours. To share costs, join a house with its code, or
                        start your own.
                    </Text>
                </View>
                {onClose ? (
                    <Pressable
                        onPress={confirmClose}
                        hitSlop={10}
                        style={({ pressed }) => [styles.close, { backgroundColor: T.soft, opacity: pressed ? 0.6 : 1 }]}
                        accessibilityRole="button"
                        accessibilityLabel="Hide"
                    >
                        <Ionicons name="close" size={14} color={T.muted} />
                    </Pressable>
                ) : null}
            </View>

            <View style={[styles.sep, { backgroundColor: T.sep }]} />

            {status === "pending" ? (
                <View style={styles.statusRow}>
                    <Ionicons name="time-outline" size={20} color={T.accent} />
                    <View style={{ flex: 1 }}>
                        <Text style={[typography.subheadlineEmphasized, { color: T.text }]}>Request sent</Text>
                        <Text style={[typography.footnote, { color: T.muted, marginTop: 1 }]}>
                            You'll join once a house admin approves it.
                        </Text>
                    </View>
                    <Pressable
                        disabled={cancel.isPending}
                        onPress={confirmCancel}
                        hitSlop={6}
                        style={({ pressed }) => [styles.pill, { backgroundColor: T.soft, opacity: pressed || cancel.isPending ? 0.6 : 1 }]}
                        accessibilityRole="button"
                    >
                        <Text style={[typography.footnoteEmphasized, { color: T.text }]}>Cancel</Text>
                    </Pressable>
                </View>
            ) : status === "not_approved" ? (
                <View style={styles.statusRow}>
                    <Ionicons name="alert-circle-outline" size={20} color={T.muted} />
                    <View style={{ flex: 1 }}>
                        <Text style={[typography.subheadlineEmphasized, { color: T.text }]}>Not approved yet</Text>
                        <Text style={[typography.footnote, { color: T.muted, marginTop: 1 }]}>
                            Check the code and try again.
                        </Text>
                    </View>
                    <Pressable
                        disabled={cancel.isPending}
                        onPress={() => cancel.mutate()}
                        hitSlop={6}
                        style={({ pressed }) => [styles.pill, { backgroundColor: T.accent, opacity: pressed || cancel.isPending ? 0.6 : 1 }]}
                        accessibilityRole="button"
                    >
                        <Text style={[typography.footnoteEmphasized, { color: "#fff" }]}>Try again</Text>
                    </Pressable>
                </View>
            ) : (
                <View>
                    <View style={styles.codeRow}>
                        <TextInput
                            value={code}
                            onChangeText={(t) => {
                                setCode(t);
                                if (error) setError("");
                            }}
                            placeholder="Paste a house code"
                            placeholderTextColor={T.placeholder}
                            autoCapitalize="characters"
                            autoCorrect={false}
                            autoComplete="off"
                            spellCheck={false}
                            maxLength={12}
                            returnKeyType="send"
                            onSubmitEditing={() => canSend && send.mutate(cleaned)}
                            style={[typography.body, styles.codeInput, { color: T.text, letterSpacing: code ? 2 : 0 }]}
                            accessibilityLabel="House code"
                        />
                        <Pressable
                            disabled={!canSend}
                            onPress={() => send.mutate(cleaned)}
                            hitSlop={6}
                            style={({ pressed }) => [styles.pill, { backgroundColor: T.accent, opacity: !canSend ? 0.45 : pressed ? 0.7 : 1 }]}
                            accessibilityRole="button"
                            accessibilityLabel="Send request"
                        >
                            {send.isPending ? (
                                <ActivityIndicator size="small" color="#fff" />
                            ) : (
                                <Text style={[typography.footnoteEmphasized, { color: "#fff" }]}>Send request</Text>
                            )}
                        </Pressable>
                    </View>
                    {error ? (
                        <Text style={[typography.footnote, { color: T.danger, paddingBottom: 10, marginTop: -4 }]}>{error}</Text>
                    ) : null}
                </View>
            )}

            <View style={[styles.sep, { backgroundColor: T.sep }]} />
            <Pressable
                onPress={() => setShowCreate(true)}
                style={({ pressed }) => [styles.action, { opacity: pressed ? 0.6 : 1 }]}
                accessibilityRole="button"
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
    close: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
    statusRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
    codeRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
    codeInput: { flex: 1, paddingVertical: 8 },
    pill: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, minWidth: 64, alignItems: "center" },
    action: { flexDirection: "row", alignItems: "center", paddingVertical: 12 },
});
