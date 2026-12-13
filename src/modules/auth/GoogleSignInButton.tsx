// src/modules/auth/GoogleSignInButton.tsx
// "Continue with Google" plus an "or" line, for the sign-in and sign-up screens. Works for both:
// the server signs in an existing account or makes a new one. Hidden when Google sign-in
// isn't available in this build.
import React, { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { router } from "expo-router";
import { useAuth } from "../../context/AuthContext";
import { typography } from "../../theme/typography";
import { googleAvailable } from "./google";
import { Message, authError, useAuthTokens } from "./ui";

function GoogleG({ size = 18 }: { size?: number }) {
    return (
        <Svg width={size} height={size} viewBox="0 0 48 48">
            <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
            <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
            <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
            <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
        </Svg>
    );
}

export function GoogleSignInButton({ disabled, onBusy }: { disabled?: boolean; onBusy?: (busy: boolean) => void }) {
    const { T } = useAuthTokens();
    const { loginWithGoogle } = useAuth();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    if (!googleAvailable) return null;

    async function onPress() {
        setBusy(true);
        onBusy?.(true);
        setError("");
        try {
            if (await loginWithGoogle()) router.replace("/(user)/dashboard");
        } catch (err: any) {
            setError(authError(err, "Couldn't sign in with Google. Try again."));
        } finally {
            setBusy(false);
            onBusy?.(false);
        }
    }

    const off = disabled || busy;
    return (
        <View>
            <Pressable
                onPress={onPress}
                disabled={off}
                accessibilityRole="button"
                accessibilityLabel="Continue with Google"
                accessibilityState={{ disabled: !!off, busy }}
                style={({ pressed }) => [
                    s.button,
                    { backgroundColor: T.card, borderColor: T.separator, opacity: disabled ? 0.45 : pressed ? 0.7 : 1 },
                ]}
            >
                {busy ? (
                    <ActivityIndicator color={T.text} />
                ) : (
                    <>
                        <GoogleG />
                        <Text style={[typography.headline, { color: T.text }]}>Continue with Google</Text>
                    </>
                )}
            </Pressable>
            <Message text={error} />

            <View style={s.orRow}>
                <View style={[s.orLine, { backgroundColor: T.separator }]} />
                <Text style={[typography.footnote, { color: T.muted }]}>or</Text>
                <View style={[s.orLine, { backgroundColor: T.separator }]} />
            </View>
        </View>
    );
}

const s = StyleSheet.create({
    button: {
        height: 52,
        borderRadius: 14,
        borderWidth: StyleSheet.hairlineWidth,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 10,
    },
    orRow: { flexDirection: "row", alignItems: "center", gap: 12, marginVertical: 20 },
    orLine: { flex: 1, height: StyleSheet.hairlineWidth },
});
