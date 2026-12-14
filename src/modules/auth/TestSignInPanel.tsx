// src/modules/auth/TestSignInPanel.tsx
// DEVELOPMENT BUILDS ONLY. Signs in to a dummy account on the local test server (test database),
// so the app can be tried on the simulator without Apple or Google. Not shown when __DEV__ is false
// (App Store and TestFlight builds), and the real server has no test sign-in at all.
// Start the test server first:  cd ozsave-back && yarn start:test
import React, { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { useAuth } from "../../context/AuthContext";
import { typography } from "../../theme/typography";
import { LOCAL_TEST_API, setDevApiBase } from "../../lib/api";
import { AuthApi } from "./api";
import { Message, authError, useAuthTokens } from "./ui";

export function TestSignInPanel() {
    const { T } = useAuthTokens();
    const { loginWithToken } = useAuth();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    if (!__DEV__) return null;

    // Return on the keyboard passes the field's own text: the last keystroke may not be in state yet
    async function onSubmit(typedPassword?: string) {
        const pw = typeof typedPassword === "string" ? typedPassword : password;
        if (busy) return;
        setBusy(true);
        setError("");
        try {
            await setDevApiBase(LOCAL_TEST_API);
            const res = await AuthApi.testLogin(email.trim().toLowerCase(), pw);
            await loginWithToken(res.data.accessToken);
            router.replace("/(user)/dashboard");
        } catch (err: any) {
            await setDevApiBase(null);
            const offline = /network request failed/i.test(String(err?.message));
            setError(offline ? "The test server isn't running. Start it with: yarn start:test" : authError(err, "Couldn't sign in."));
        } finally {
            setBusy(false);
        }
    }

    const input = [styles.input, typography.body, { backgroundColor: T.card, color: T.text }];
    return (
        <View style={[styles.box, { borderColor: T.separator }]}>
            <Text style={[typography.footnoteEmphasized, { color: T.muted }]}>TEST SIGN-IN · DEVELOPMENT ONLY</Text>
            <Text style={[typography.footnote, { color: T.muted }]}>Dummy accounts on the local test server.</Text>
            <TextInput
                value={email}
                onChangeText={(v) => { setEmail(v); if (error) setError(""); }}
                placeholder="Test email"
                placeholderTextColor={T.placeholder}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                editable={!busy}
                style={input}
            />
            <TextInput
                value={password}
                onChangeText={(v) => { setPassword(v); if (error) setError(""); }}
                placeholder="Test password"
                placeholderTextColor={T.placeholder}
                secureTextEntry
                autoCapitalize="none"
                editable={!busy}
                returnKeyType="go"
                onSubmitEditing={(e) => onSubmit(e.nativeEvent.text)}
                style={input}
            />
            <Pressable
                onPress={() => onSubmit()}
                disabled={busy}
                accessibilityRole="button"
                style={({ pressed }) => [styles.button, { backgroundColor: T.chip, opacity: pressed ? 0.7 : 1 }]}
            >
                {busy ? <ActivityIndicator color={T.text} /> : <Text style={[typography.headline, { color: T.text }]}>Sign in to test server</Text>}
            </Pressable>
            <Message text={error} />
        </View>
    );
}

const styles = StyleSheet.create({
    box: { marginTop: 28, borderWidth: StyleSheet.hairlineWidth, borderStyle: "dashed", borderRadius: 14, padding: 14, gap: 8 },
    input: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11 },
    button: { height: 46, borderRadius: 12, alignItems: "center", justifyContent: "center", marginTop: 2 },
});
