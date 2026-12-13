// src/modules/auth/AppleSignInButton.tsx
// "Continue with Apple" for the sign-in screen, using Apple's own button (App Review expects it).
// Same size and corners as the Google button. Shown only on iPhones that support it.
import React, { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { useAuth } from "../../context/AuthContext";
import { AppleAuthentication, appleSignInAvailable } from "./apple";
import { Message, authError, useAuthTokens } from "./ui";

const HEIGHT = 52;
const RADIUS = 14;

export function AppleSignInButton({ disabled, onBusy }: { disabled?: boolean; onBusy?: (busy: boolean) => void }) {
    const { isDark } = useAuthTokens();
    const { loginWithApple } = useAuth();
    const [available, setAvailable] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        let alive = true;
        appleSignInAvailable().then((ok) => alive && setAvailable(ok));
        return () => {
            alive = false;
        };
    }, []);

    if (!available || !AppleAuthentication) return null;
    const Apple = AppleAuthentication;

    async function onPress() {
        if (disabled || busy) return;
        setBusy(true);
        onBusy?.(true);
        setError("");
        try {
            if (await loginWithApple()) router.replace("/(user)/dashboard");
        } catch (err: any) {
            setError(authError(err, "Couldn't sign in with Apple. Try again."));
        } finally {
            setBusy(false);
            onBusy?.(false);
        }
    }

    return (
        <View style={s.wrap}>
            {busy ? (
                <View style={[s.busy, { backgroundColor: isDark ? "#FFFFFF" : "#000000" }]}>
                    <ActivityIndicator color={isDark ? "#000000" : "#FFFFFF"} />
                </View>
            ) : (
                <View style={{ opacity: disabled ? 0.45 : 1 }} pointerEvents={disabled ? "none" : "auto"}>
                    <Apple.AppleAuthenticationButton
                        buttonType={Apple.AppleAuthenticationButtonType.CONTINUE}
                        buttonStyle={isDark ? Apple.AppleAuthenticationButtonStyle.WHITE : Apple.AppleAuthenticationButtonStyle.BLACK}
                        cornerRadius={RADIUS}
                        style={s.button}
                        onPress={onPress}
                    />
                </View>
            )}
            <Message text={error} />
        </View>
    );
}

const s = StyleSheet.create({
    wrap: { marginBottom: 12 },
    button: { height: HEIGHT, width: "100%" },
    busy: { height: HEIGHT, borderRadius: RADIUS, alignItems: "center", justifyContent: "center" },
});
