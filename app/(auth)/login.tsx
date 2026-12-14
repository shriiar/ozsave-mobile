// app/(auth)/login.tsx
//
// Sign in. OzSave accounts come only from Sign in with Apple and Google: the server makes the
// account the first time and signs in the same account after that, so there's no separate sign-up.
// The screen is just the app tile, a title and the two buttons, centred; the one you used last time
// on this phone is marked "Last used".
import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { AuthHeader, AuthScreen, useAuthTokens } from "../../src/modules/auth/ui";
import { GoogleSignInButton } from "../../src/modules/auth/GoogleSignInButton";
import { AppleSignInButton } from "../../src/modules/auth/AppleSignInButton";
import { TestSignInPanel } from "../../src/modules/auth/TestSignInPanel";
import { useLastSignIn } from "../../src/modules/auth/lastUsed";
import { typography } from "../../src/theme/typography";
import { openPrivacyPolicy } from "../../src/lib/legal";

export default function Login() {
    const { T } = useAuthTokens();
    const lastUsed = useLastSignIn();
    const [googleBusy, setGoogleBusy] = useState(false);
    const [appleBusy, setAppleBusy] = useState(false);

    return (
        // development builds only: dummy accounts on the local test server
        <AuthScreen footer={__DEV__ ? <TestSignInPanel /> : null}>
            <AuthHeader title="Welcome" subtitle="Sign in to OzSave" />

            <View>
                <AppleSignInButton disabled={googleBusy} onBusy={setAppleBusy} lastUsed={lastUsed === "apple"} />
                <GoogleSignInButton disabled={appleBusy} onBusy={setGoogleBusy} lastUsed={lastUsed === "google"} />
            </View>

            <Text style={[typography.footnote, s.note, { color: T.muted }]}>
                New here? Signing in creates your account.
            </Text>
            <Pressable onPress={openPrivacyPolicy} hitSlop={10} style={s.privacy} accessibilityRole="link">
                <Text style={[typography.footnote, { color: T.muted, textDecorationLine: "underline" }]}>Privacy Policy</Text>
            </Pressable>
        </AuthScreen>
    );
}

const s = StyleSheet.create({
    note: { textAlign: "center", marginTop: 20 },
    privacy: { alignSelf: "center", marginTop: 8 },
});
