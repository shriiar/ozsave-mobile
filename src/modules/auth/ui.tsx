// Shared pieces for the sign-in, sign-up, verify and forgot-password screens, in the app's grouped iOS
// style (light/dark grouped background, white inset cards, orange action button).
import React, { forwardRef, useImperativeHandle, useRef, useState } from "react";
import {
    ActivityIndicator,
    KeyboardAvoidingView,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
    type TextInputProps,
} from "react-native";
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

/** How long before "Resend code" is offered again */
export const RESEND_WAIT_MS = 60 * 1000;

export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

/** Page with the grouped background, keyboard handling, an optional back button and a footer at the bottom. */
export function AuthScreen({
    children,
    footer,
    onBack,
}: {
    children: React.ReactNode;
    footer?: React.ReactNode;
    onBack?: () => void;
}) {
    const { T } = useAuthTokens();
    return (
        <SafeAreaView style={{ flex: 1, backgroundColor: T.page }} edges={["top", "bottom"]}>
            <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
                {onBack ? (
                    <Pressable
                        onPress={onBack}
                        hitSlop={12}
                        accessibilityRole="button"
                        accessibilityLabel="Back"
                        style={({ pressed }) => [s.back, { backgroundColor: T.card, opacity: pressed ? 0.6 : 1 }]}
                    >
                        <Ionicons name="chevron-back" size={20} color={T.text} />
                    </Pressable>
                ) : null}
                <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" bounces={false}>
                    <View style={s.body}>{children}</View>
                    {footer ? <View style={s.footer}>{footer}</View> : null}
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}

/** Icon, title and one line under it. `soft` makes a light circle (verify, reset) instead of the app tile. */
export function AuthHeader({
    icon,
    title,
    subtitle,
    soft = false,
}: {
    /** "logo" shows the app's own icon; otherwise an Ionicon for the step (mail, key…). */
    icon: keyof typeof Ionicons.glyphMap | "logo";
    title: string;
    subtitle?: React.ReactNode;
    soft?: boolean;
}) {
    const { T } = useAuthTokens();
    return (
        <View style={s.header}>
            {icon === "logo" ? (
                <AppLogo size={64} style={s.logo} />
            ) : (
                <View style={[s.icon, soft ? { backgroundColor: T.accentSoft, borderRadius: 32 } : { backgroundColor: T.accent }]}>
                    <Ionicons name={icon} size={30} color={soft ? T.accent : "#fff"} />
                </View>
            )}
            <Text style={[typography.title1, { color: T.text, textAlign: "center" }]}>{title}</Text>
            {subtitle ? <Text style={[typography.subheadline, s.subtitle, { color: T.muted }]}>{subtitle}</Text> : null}
        </View>
    );
}

/** White inset card holding fields, with hairlines between them. */
export function FieldGroup({ children, error }: { children: React.ReactNode; error?: boolean }) {
    const { T } = useAuthTokens();
    const items = React.Children.toArray(children).filter(Boolean);
    return (
        <View style={[s.group, { backgroundColor: T.card }, error ? { borderWidth: 1, borderColor: T.dangerSoft } : null]}>
            {items.map((child, i) => (
                <View key={i}>
                    {i > 0 ? <View style={[s.sep, { backgroundColor: T.separator }]} /> : null}
                    {child}
                </View>
            ))}
        </View>
    );
}

type FieldProps = Omit<TextInputProps, "style"> & { secure?: boolean };

/** One text row in a FieldGroup. `secure` adds the show/hide eye. */
export const Field = forwardRef<TextInput, FieldProps>(function Field({ secure, ...props }, ref) {
    const { T } = useAuthTokens();
    const [shown, setShown] = useState(false);
    return (
        <View style={s.fieldRow}>
            <TextInput
                ref={ref}
                placeholderTextColor={T.placeholder}
                secureTextEntry={secure && !shown}
                autoCorrect={false}
                {...props}
                style={[typography.body, s.input, { color: T.text }]}
            />
            {secure ? (
                <Pressable
                    onPress={() => setShown((v) => !v)}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={shown ? "Hide password" : "Show password"}
                >
                    <Ionicons name={shown ? "eye-off-outline" : "eye-outline"} size={20} color={T.placeholder} />
                </Pressable>
            ) : null}
        </View>
    );
});

export function PrimaryButton({
    title,
    onPress,
    busy,
    disabled,
}: {
    title: string;
    onPress: () => void;
    busy?: boolean;
    disabled?: boolean;
}) {
    const { T } = useAuthTokens();
    const off = disabled || busy;
    return (
        <Pressable
            onPress={onPress}
            disabled={off}
            accessibilityRole="button"
            accessibilityState={{ disabled: !!off, busy: !!busy }}
            style={({ pressed }) => [s.button, { backgroundColor: T.accent, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 }]}
        >
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={[typography.headline, { color: "#fff" }]}>{title}</Text>}
        </Pressable>
    );
}

/** Small orange text button. */
export function TextLink({ title, onPress, disabled, align }: { title: string; onPress: () => void; disabled?: boolean; align?: "left" | "right" | "center" }) {
    const { T } = useAuthTokens();
    return (
        <Pressable onPress={onPress} disabled={disabled} hitSlop={8} accessibilityRole="button" style={align ? { alignSelf: align === "left" ? "flex-start" : align === "right" ? "flex-end" : "center" } : null}>
            {({ pressed }) => (
                <Text style={[typography.subheadline, { color: disabled ? T.muted : T.accent, opacity: pressed ? 0.6 : 1 }]}>{title}</Text>
            )}
        </Pressable>
    );
}

/** "New to OzSave? Create account" style line. */
export function FooterLine({ text, link, onPress }: { text: string; link: string; onPress: () => void }) {
    const { T } = useAuthTokens();
    return (
        <View style={s.footerLine}>
            <Text style={[typography.subheadline, { color: T.muted }]}>{text} </Text>
            <TextLink title={link} onPress={onPress} />
        </View>
    );
}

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

export const PASSWORD_RULES = [
    { label: "6 or more characters", ok: (p: string) => p.length >= 6 },
    { label: "Upper and lower case letters", ok: (p: string) => /[A-Z]/.test(p) && /[a-z]/.test(p) },
    { label: "A number", ok: (p: string) => /\d/.test(p) },
];
export const passwordOk = (p: string) => PASSWORD_RULES.every((r) => r.ok(p));

/** Live checklist under a new password. */
export function PasswordRules({ password }: { password: string }) {
    const { T } = useAuthTokens();
    return (
        <View style={s.rules}>
            {PASSWORD_RULES.map((r) => {
                const ok = r.ok(password);
                return (
                    <View key={r.label} style={s.rule}>
                        <Ionicons name={ok ? "checkmark-circle" : "ellipse-outline"} size={16} color={ok ? "#34C759" : T.placeholder} />
                        <Text style={[typography.footnote, { color: ok ? T.text : T.muted }]}>{r.label}</Text>
                    </View>
                );
            })}
        </View>
    );
}

export type CodeBoxesHandle = { focus: () => void; clear: () => void };

/**
 * Six digit boxes over one hidden field, so iOS can offer the code from Mail/Messages and paste works.
 * Calls onComplete when the sixth digit goes in.
 */
export const CodeBoxes = forwardRef<CodeBoxesHandle, {
    value: string;
    onChange: (v: string) => void;
    onComplete?: (v: string) => void;
    error?: boolean;
    disabled?: boolean;
}>(function CodeBoxes({ value, onChange, onComplete, error, disabled }, ref) {
    const { T } = useAuthTokens();
    const input = useRef<TextInput>(null);
    const [focused, setFocused] = useState(false);
    useImperativeHandle(ref, () => ({
        focus: () => input.current?.focus(),
        clear: () => {
            onChange("");
            input.current?.focus();
        },
    }));

    return (
        <Pressable onPress={() => input.current?.focus()} style={s.codeRow} accessibilityLabel="Verification code" accessibilityValue={{ text: value }}>
            {Array.from({ length: 6 }).map((_, i) => {
                const active = focused && (i === value.length || (i === 5 && value.length === 6));
                return (
                    <View
                        key={i}
                        style={[
                            s.codeBox,
                            { backgroundColor: T.card, borderColor: error ? T.danger : active ? T.accent : "transparent" },
                        ]}
                    >
                        <Text style={[typography.title2, { color: T.text }]}>{value[i] ?? ""}</Text>
                    </View>
                );
            })}
            <TextInput
                ref={input}
                value={value}
                onChangeText={(v) => {
                    if (disabled) return; // checking: ignore, but keep the keyboard up
                    const digits = v.replace(/\D/g, "").slice(0, 6);
                    onChange(digits);
                    if (digits.length === 6 && digits !== value) onComplete?.(digits);
                }}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                maxLength={6}
                autoFocus
                caretHidden
                style={s.hiddenInput}
            />
        </Pressable>
    );
});

/** "Resend code in 0:42", then a tappable "Resend code". */
export function ResendLine({ secondsLeft, busy, onResend }: { secondsLeft: number; busy?: boolean; onResend: () => void }) {
    const { T } = useAuthTokens();
    if (busy) return <ActivityIndicator style={{ marginTop: 18 }} color={T.muted} />;
    if (secondsLeft > 0) {
        const m = Math.floor(secondsLeft / 60);
        const sec = String(secondsLeft % 60).padStart(2, "0");
        return <Text style={[typography.subheadline, { color: T.muted, textAlign: "center", marginTop: 18 }]}>Resend code in {m}:{sec}</Text>;
    }
    return (
        <View style={{ marginTop: 18 }}>
            <TextLink title="Resend code" onPress={onResend} align="center" />
        </View>
    );
}

/** Counts down once a second from `until` (ms timestamp). */
export function useCountdown(until: number) {
    const [now, setNow] = useState(Date.now());
    React.useEffect(() => {
        setNow(Date.now()); // count from now, not from when the screen opened
        if (until <= Date.now()) return;
        const t = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(t);
    }, [until]);
    return Math.max(0, Math.ceil((until - now) / 1000));
}

export function Gap({ h }: { h: number }) {
    return <View style={{ height: h }} />;
}

export type { Tokens };

const s = StyleSheet.create({
    scroll: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 56, paddingBottom: 16 },
    body: { flex: 1, width: "100%", maxWidth: 480, alignSelf: "center" },
    footer: { paddingTop: 24, alignItems: "center" },
    back: {
        position: "absolute",
        top: 8,
        left: 16,
        zIndex: 2,
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: "center",
        justifyContent: "center",
    },
    header: { alignItems: "center", marginBottom: 28 },
    icon: { width: 64, height: 64, borderRadius: 16, alignItems: "center", justifyContent: "center", marginBottom: 18 },
    logo: { marginBottom: 18 },
    subtitle: { textAlign: "center", marginTop: 6, paddingHorizontal: 12 },
    group: { borderRadius: 12, overflow: "hidden" },
    sep: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
    fieldRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, minHeight: 50, gap: 10 },
    input: { flex: 1, paddingVertical: 13 },
    button: { height: 52, borderRadius: 14, alignItems: "center", justifyContent: "center", marginTop: 20 },
    footerLine: { flexDirection: "row", alignItems: "center", justifyContent: "center", flexWrap: "wrap" },
    message: { flexDirection: "row", alignItems: "flex-start", gap: 6, marginTop: 12, paddingHorizontal: 4 },
    rules: { marginTop: 10, gap: 6, paddingHorizontal: 4 },
    rule: { flexDirection: "row", alignItems: "center", gap: 8 },
    codeRow: { flexDirection: "row", justifyContent: "center", gap: 8 },
    codeBox: { width: 46, height: 56, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: 2 },
    // covers the boxes so a tap anywhere on them focuses it; nearly invisible (fully invisible fields can refuse focus)
    hiddenInput: { ...StyleSheet.absoluteFillObject, opacity: 0.02, color: "transparent", fontSize: 1 },
});
