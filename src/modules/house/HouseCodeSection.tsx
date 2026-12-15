// House code and join requests, shown in Profile.
//   HouseCodeRow: under the house name, for every member: the code, Copy and Share
//                 (and, for the admin, make a new code).
//   JoinRequestsSection: admin only: people who sent the code, with Approve / Decline.
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, Share, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { GlassView } from "../../components/Glass";
import * as Clipboard from "expo-clipboard";
import Toast from "react-native-toast-message";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSpring, withTiming } from "react-native-reanimated";

import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import { accentColor } from "../../theme/accent";
import { typography } from "../../theme/typography";
import { useScreenActive } from "../../hooks/useScreenActive";
import { SectionHeader, Separator, type Tokens } from "../cost/AddCostModal";
import { HouseApi, type HouseJoinRequest } from "./api";

function initials(name?: string) {
    const s = (name ?? "").trim();
    if (!s) return "?";
    return s.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
}

/** "K7P4QX" → "K7P 4QX", easier to read out. */
const spaced = (code: string) => (code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code);

// One character of the code. When it changes, the new one drops in from above while the old one slides
// down and out, like the iOS Timer's digits; `delay` staggers the characters into a wave.
const CHAR_H = 26;
function RollingChar({ ch, delay, color, style }: { ch: string; delay: number; color: string; style: any }) {
    const prev = useRef(ch);
    const [old, setOld] = useState<string | null>(null);
    const p = useSharedValue(1); // 0 = old showing, 1 = new in place
    useEffect(() => {
        if (prev.current === ch) return;
        setOld(prev.current);
        prev.current = ch;
        p.value = 0;
        p.value = withDelay(delay, withSpring(1, { damping: 13, stiffness: 190, mass: 0.8 }));
    }, [ch, delay, p]);
    const inStyle = useAnimatedStyle(() => ({ transform: [{ translateY: (p.value - 1) * CHAR_H }], opacity: Math.min(1, p.value * 1.6) }));
    const outStyle = useAnimatedStyle(() => ({ transform: [{ translateY: p.value * CHAR_H }], opacity: Math.max(0, 1 - p.value * 1.6) }));
    return (
        <View style={{ overflow: "hidden" }}>
            <Animated.Text style={[style, { color }, inStyle]}>{ch}</Animated.Text>
            {old !== null ? (
                <Animated.Text style={[style, { color, position: "absolute", left: 0, top: 0 }, outStyle]}>{old}</Animated.Text>
            ) : null}
        </View>
    );
}

export function HouseCodeRow({ T, isAdmin, houseId }: { T: Tokens; isAdmin: boolean; houseId?: string }) {
    const queryClient = useQueryClient();
    const scheme = useTheme().resolvedTheme === "dark" ? "dark" : "light";
    const [copied, setCopied] = useState(false);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

    const { data, isLoading, isError, refetch } = useQuery({
        queryKey: ["houseCode", houseId],
        queryFn: () => HouseApi.getCode(),
        enabled: !!houseId,
        staleTime: 5 * 60_000,
    });
    const code = data?.code;

    const renew = useMutation({
        mutationFn: () => HouseApi.newCode(),
        onSuccess: (res) => {
            queryClient.setQueryData(["houseCode", houseId], res);
            Toast.show({ type: "success", text1: "New code made", text2: "The old code no longer works.", position: "top" });
        },
        onError: (err: any) => Alert.alert("Couldn't make a new code", err?.message || "Please try again."),
    });

    // The refresh icon spins while the new code is being made
    const spin = useSharedValue(0);
    useEffect(() => {
        if (renew.isPending) {
            spin.value = 0;
            spin.value = withRepeat(withTiming(1, { duration: 700, easing: Easing.linear }), -1);
        } else {
            cancelAnimation(spin);
            spin.value = withTiming(Math.ceil(spin.value), { duration: 250 });
        }
    }, [renew.isPending, spin]);
    const spinStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value * 360}deg` }] }));

    async function copy() {
        if (!code) return;
        await Clipboard.setStringAsync(code);
        setCopied(true);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), 2000);
    }

    function share() {
        if (!code) return;
        Share.share({ message: `Join my house on OzSave. Paste this code on the Home tab: ${code}` });
    }

    function confirmRenew() {
        Alert.alert(
            "Make a new code?",
            "The current code will stop working. Requests already sent stay in your list.",
            [
                { text: "Cancel", style: "cancel" },
                { text: "New code", style: "destructive", onPress: () => renew.mutate() },
            ],
        );
    }

    return (
        <View style={styles.codeRow}>
            <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[typography.footnote, { color: T.muted }]}>House code</Text>
                {code ? (
                    <View
                        style={{ flexDirection: "row", marginTop: 2 }}
                        accessible
                        accessibilityLabel={`House code ${code.split("").join(" ")}`}
                    >
                        {spaced(code)
                            .split("")
                            .map((ch, i) => (
                                <RollingChar key={i} ch={ch} delay={i * 45} color={T.text} style={[typography.title3, styles.code]} />
                            ))}
                    </View>
                ) : isError ? (
                    <Pressable onPress={() => refetch()} hitSlop={6}>
                        <Text style={[typography.subheadline, { color: T.accent, marginTop: 2 }]}>Couldn't load. Tap to retry</Text>
                    </Pressable>
                ) : (
                    <ActivityIndicator style={{ alignSelf: "flex-start", marginTop: 6 }} color={T.muted} />
                )}
            </View>

            {/* Glass buttons, like the + and filter buttons in the page headers */}
            {isAdmin ? (
                <Pressable
                    onPress={confirmRenew}
                    disabled={!code || renew.isPending}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Make a new code"
                >
                    <GlassView isInteractive colorScheme={scheme} style={styles.iconBtn}>
                        <Animated.View style={spinStyle}>
                            <Ionicons name="refresh" size={18} color={T.text} />
                        </Animated.View>
                    </GlassView>
                </Pressable>
            ) : null}
            <Pressable onPress={share} disabled={!code || isLoading} hitSlop={8} accessibilityRole="button" accessibilityLabel="Share code">
                <GlassView isInteractive colorScheme={scheme} style={styles.iconBtn}>
                    <Ionicons name="share-outline" size={18} color={T.text} />
                </GlassView>
            </Pressable>
            <Pressable onPress={copy} disabled={!code} hitSlop={8} accessibilityRole="button" accessibilityLabel={copied ? "Copied" : "Copy code"}>
                <GlassView isInteractive tintColor={accentColor(scheme === "dark")} colorScheme={scheme} style={styles.copyBtn}>
                    <Ionicons name={copied ? "checkmark" : "copy-outline"} size={15} color="#FFFFFF" />
                    <Text style={[typography.subheadline, { color: "#FFFFFF", fontWeight: "600" }]}>{copied ? "Copied" : "Copy"}</Text>
                </GlassView>
            </Pressable>
        </View>
    );
}

export function JoinRequestsSection({ T }: { T: Tokens }) {
    const queryClient = useQueryClient();
    const { refreshUser } = useAuth();
    const { isActiveScreen } = useScreenActive();
    const [busyId, setBusyId] = useState<string | null>(null);

    const { data: requests = [], isLoading, isFetching, refetch } = useQuery({
        queryKey: ["houseJoinRequests"],
        queryFn: () => HouseApi.requests(),
        refetchInterval: isActiveScreen ? 30_000 : false,
        refetchIntervalInBackground: false,
        refetchOnMount: "always",
    });

    async function act(r: HouseJoinRequest, approve: boolean) {
        const name = r.user.name || "This person";
        setBusyId(r._id);
        try {
            if (approve) {
                await HouseApi.approve(r._id);
                await refreshUser(); // the member list grows
                Toast.show({ type: "success", text1: `${name} joined the house`, position: "top" });
            } else {
                await HouseApi.decline(r._id);
                Toast.show({ type: "success", text1: "Request declined", position: "top" });
            }
        } catch (err: any) {
            Alert.alert(approve ? "Couldn't approve" : "Couldn't decline", err?.message || "Please try again.");
        } finally {
            setBusyId(null);
            queryClient.invalidateQueries({ queryKey: ["houseJoinRequests"] });
        }
    }

    function confirmApprove(r: HouseJoinRequest) {
        const name = r.user.name || "this person";
        Alert.alert(`Let ${name} join?`, `${r.user.email ?? ""}\n\nThey'll see the house's shared costs, bills and balances.`.trim(), [
            { text: "Cancel", style: "cancel" },
            { text: "Approve", onPress: () => act(r, true) },
        ]);
    }

    function confirmDecline(r: HouseJoinRequest) {
        const name = r.user.name || "this person";
        Alert.alert(`Decline ${name}?`, "They'll see that their request wasn't approved. They can send a new one.", [
            { text: "Cancel", style: "cancel" },
            { text: "Decline", style: "destructive", onPress: () => act(r, false) },
        ]);
    }

    return (
        <>
            <SectionHeader
                title={requests.length ? `REQUESTS · ${requests.length}` : "REQUESTS"}
                T={T}
                right={
                    <Pressable
                        onPress={() => refetch()}
                        disabled={isFetching}
                        hitSlop={10}
                        style={({ pressed }) => [styles.refreshBtn, { opacity: pressed ? 0.6 : 1 }]}
                        accessibilityRole="button"
                        accessibilityLabel="Refresh requests"
                    >
                        {isFetching && !isLoading ? (
                            <ActivityIndicator size="small" color={T.accent} />
                        ) : (
                            <>
                                <Ionicons name="refresh" size={14} color={T.accent} />
                                <Text style={[typography.footnote, { color: T.accent, fontWeight: "600" }]}>Refresh</Text>
                            </>
                        )}
                    </Pressable>
                }
            />
            <View style={[styles.card, { backgroundColor: T.card }]}>
                {isLoading && requests.length === 0 ? (
                    <ActivityIndicator style={{ paddingVertical: 18 }} color={T.muted} />
                ) : requests.length === 0 ? (
                    <Text style={[typography.footnote, styles.empty, { color: T.muted }]}>
                        No requests right now. Share the house code; anyone who sends it shows up here for you to approve.
                    </Text>
                ) : (
                    requests.map((r, i) => {
                        const busy = busyId === r._id;
                        return (
                            <View key={r._id}>
                                {i > 0 ? <Separator T={T} inset={62} /> : null}
                                <View style={styles.requestRow}>
                                    <View style={[styles.avatar, { backgroundColor: T.chip }]}>
                                        <Text style={{ color: T.muted, fontWeight: "700", fontSize: 12 }}>{initials(r.user.name)}</Text>
                                    </View>
                                    <View style={{ flex: 1, minWidth: 0 }}>
                                        <Text style={[typography.body, { color: T.text }]} numberOfLines={1}>
                                            {r.user.name || "Unnamed"}
                                        </Text>
                                        <Text style={[typography.footnote, { color: T.muted, marginTop: 1 }]} numberOfLines={1}>
                                            {r.user.email}
                                        </Text>
                                    </View>
                                    {busy ? (
                                        <ActivityIndicator color={T.muted} />
                                    ) : (
                                        <>
                                            <Pressable
                                                disabled={!!busyId}
                                                onPress={() => confirmDecline(r)}
                                                hitSlop={6}
                                                style={({ pressed }) => [styles.pill, { backgroundColor: T.chip, opacity: pressed ? 0.6 : 1 }]}
                                                accessibilityRole="button"
                                                accessibilityLabel={`Decline ${r.user.name}`}
                                            >
                                                <Text style={[typography.footnote, { color: T.text, fontWeight: "600" }]}>Decline</Text>
                                            </Pressable>
                                            <Pressable
                                                disabled={!!busyId}
                                                onPress={() => confirmApprove(r)}
                                                hitSlop={6}
                                                style={({ pressed }) => [styles.pill, { backgroundColor: T.accent, opacity: pressed ? 0.7 : 1 }]}
                                                accessibilityRole="button"
                                                accessibilityLabel={`Approve ${r.user.name}`}
                                            >
                                                <Text style={[typography.footnote, { color: "#FFFFFF", fontWeight: "600" }]}>Approve</Text>
                                            </Pressable>
                                        </>
                                    )}
                                </View>
                            </View>
                        );
                    })
                )}
            </View>
        </>
    );
}

const styles = StyleSheet.create({
    card: { borderRadius: 14, overflow: "hidden" },
    codeRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
    code: { fontWeight: "700", letterSpacing: 2, fontVariant: ["tabular-nums"] },
    iconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", overflow: "hidden" },
    copyBtn: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 14, height: 36, borderRadius: 18, overflow: "hidden" },
    requestRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
    avatar: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
    refreshBtn: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 20 },
    pill: { borderRadius: 999, paddingHorizontal: 11, paddingVertical: 6 },
    empty: { paddingHorizontal: 16, paddingVertical: 14 },
});
