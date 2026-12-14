// Shared pieces for the sign-in screen, in the app's grouped iOS style (light/dark grouped
// background, the app tile, Apple and Google buttons).
import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { useTokens, type Tokens } from "../cost/AddCostModal";
import { AppLogo } from "../../components/AppLogo";

export function useAuthTokens() {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    return { T: useTokens(isDark), isDark };
}

/** The most useful message from a failed request: a field's own reason first, then the server message. */
export function authError(err: any, fallback = "Something went wrong. Try again."): string {
    const info = err?.response?.data?.errorInfo;
    if (Array.isArray(info)) {
        for (const i of info) {
            const first = i?.constraints && Object.values(i.constraints)[0];
            if (typeof first === "string" && first.trim()) return first;
        }
    }
    const msg = err?.response?.data?.message ?? err?.message;
    if (typeof msg === "string" && msg.trim() && msg !== "Validation failed") return msg;
    return fallback;
}

/** Page with the grouped background. */
export function AuthScreen({ children }: { children: React.ReactNode }) {
    const { T } = useAuthTokens();
    return (
        <SafeAreaView style={{ flex: 1, backgroundColor: T.page }} edges={["top", "bottom"]}>
            <ScrollView contentContainerStyle={s.scroll} bounces={false}>
                <View style={s.body}>{children}</View>
            </ScrollView>
        </SafeAreaView>
    );
}

/** The app tile, a title and one line under it. */
export function AuthHeader({ title, subtitle }: { icon?: "logo"; title: string; subtitle?: React.ReactNode }) {
    const { T } = useAuthTokens();
    return (
        <View style={s.header}>
            <AppLogo size={64} style={s.logo} />
            <Text style={[typography.title1, { color: T.text, textAlign: "center" }]}>{title}</Text>
            {subtitle ? <Text style={[typography.subheadline, s.subtitle, { color: T.muted }]}>{subtitle}</Text> : null}
        </View>
    );
}

/** An error (or info) line under a button. */
export function Message({ text, kind = "error" }: { text?: string; kind?: "error" | "info" }) {
    const { T } = useAuthTokens();
    if (!text) return null;
    return (
        <View style={s.message} accessibilityLiveRegion="polite">
            <Ionicons name={kind === "error" ? "alert-circle" : "checkmark-circle"} size={16} color={kind === "error" ? T.danger : "#34C759"} />
            <Text style={[typography.footnote, { color: kind === "error" ? T.danger : T.muted, flex: 1 }]}>{text}</Text>
        </View>
    );
}

export type { Tokens };

const s = StyleSheet.create({
    scroll: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 56, paddingBottom: 16 },
    body: { flex: 1, width: "100%", maxWidth: 480, alignSelf: "center" },
    header: { alignItems: "center", marginBottom: 28 },
    logo: { marginBottom: 18 },
    subtitle: { textAlign: "center", marginTop: 6, paddingHorizontal: 12 },
    message: { flexDirection: "row", alignItems: "flex-start", gap: 6, marginTop: 12, paddingHorizontal: 4 },
});
