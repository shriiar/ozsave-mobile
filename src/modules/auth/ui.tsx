// Shared pieces for the sign-in screen, in the app's grouped iOS style (light/dark grouped
// background, the app tile, Apple and Google buttons).
import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@/src/components/Icon";
import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { useTokens, type Tokens } from "../cost/AddCostModal";
import { AppLogo } from "../../components/AppLogo";
import { accentColor } from "../../theme/accent";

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

/** Page with the grouped background. Its content sits in the middle of the screen; `footer` (the
 *  development-only test sign-in) goes underneath without pushing it off centre. */
export function AuthScreen({ children, footer }: { children: React.ReactNode; footer?: React.ReactNode }) {
    const { T } = useAuthTokens();
    return (
        <SafeAreaView style={{ flex: 1, backgroundColor: T.page }} edges={["top", "bottom"]}>
            <ScrollView contentContainerStyle={s.scroll} bounces={false} keyboardShouldPersistTaps="handled">
                <View style={s.body}>{children}</View>
                {footer ? <View style={s.footer}>{footer}</View> : null}
            </ScrollView>
        </SafeAreaView>
    );
}

/** The app tile, a title and one line under it. */
export function AuthHeader({ title, subtitle }: { icon?: "logo"; title: string; subtitle?: React.ReactNode }) {
    const { T } = useAuthTokens();
    return (
        <View style={s.header}>
            <AppLogo size={88} style={s.logo} />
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

/** The small "Last used" capsule that sits on the top edge of the sign-in button you used last time. */
export function LastUsedBadge() {
    const { isDark } = useAuthTokens();
    return (
        <View pointerEvents="none" style={[s.badge, { backgroundColor: accentColor(isDark) }]}>
            <Text style={s.badgeText} accessibilityLabel="Last used">
                Last used
            </Text>
        </View>
    );
}

export type { Tokens };

const s = StyleSheet.create({
    scroll: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 24, paddingBottom: 16 },
    body: { flex: 1, width: "100%", maxWidth: 420, alignSelf: "center", justifyContent: "center" },
    footer: { width: "100%", maxWidth: 420, alignSelf: "center" },
    header: { alignItems: "center", marginBottom: 44 },
    logo: { marginBottom: 22 },
    badge: {
        position: "absolute",
        top: -9,
        right: 16,
        zIndex: 2,
        height: 20,
        paddingHorizontal: 9,
        borderRadius: 10,
        alignItems: "center",
        justifyContent: "center",
    },
    badgeText: { fontSize: 11, fontWeight: "600", lineHeight: 13, color: "#FFFFFF", letterSpacing: 0.2 },
    subtitle: { textAlign: "center", marginTop: 6, paddingHorizontal: 12 },
    message: { flexDirection: "row", alignItems: "flex-start", gap: 6, marginTop: 12, paddingHorizontal: 4 },
});
