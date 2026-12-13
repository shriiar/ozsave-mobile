// app/(auth)/login.tsx
//
// Sign in, in the app's grouped style. Sign-up, email verification and password reset are turned
// off (Google or Apple only), so their links are commented out below. Email and password sign-in
// stays for accounts made before that.
import React, { useRef, useState } from "react";
import { TextInput } from "react-native";
import { router } from "expo-router";
import { useAuth } from "../../src/context/AuthContext";
import {
    AuthHeader,
    AuthScreen,
    Field,
    FieldGroup,
    // FooterLine,
    Gap,
    Message,
    PrimaryButton,
    // TextLink,
    authError,
    isEmail,
} from "../../src/modules/auth/ui";
import { GoogleSignInButton } from "../../src/modules/auth/GoogleSignInButton";
import { AppleSignInButton } from "../../src/modules/auth/AppleSignInButton";

// function needsVerify(err: any) {
//     const msg = String(err?.response?.data?.message ?? err?.message ?? "").toLowerCase();
//     return ["verification is pending", "verify your account", "not verified", "account verification"].some((m) => msg.includes(m));
// }

export default function Login() {
    const { login } = useAuth();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [googleBusy, setGoogleBusy] = useState(false);
    const [appleBusy, setAppleBusy] = useState(false);
    const passwordRef = useRef<TextInput>(null);

    const cleanEmail = email.trim().toLowerCase();

    async function onSubmit() {
        if (!isEmail(cleanEmail)) return setError("Enter your email address.");
        if (!password) return setError("Enter your password.");
        setBusy(true);
        setError("");
        try {
            await login(cleanEmail, password);
            router.replace("/(user)/dashboard");
        } catch (err: any) {
            // if (needsVerify(err)) {
            //     router.replace({ pathname: "/(auth)/verify", params: { email: cleanEmail } });
            //     return;
            // }
            setError(authError(err, "Couldn't sign in. Try again."));
        } finally {
            setBusy(false);
        }
    }

    return (
        // footer={<FooterLine text="New to OzSave?" link="Create account" onPress={() => !busy && router.push("/(auth)/signup")} />}
        <AuthScreen>
            <AuthHeader icon="logo" title="Welcome back" subtitle="Sign in to OzSave" />

            <AppleSignInButton disabled={busy || googleBusy} onBusy={setAppleBusy} />
            <GoogleSignInButton disabled={busy || appleBusy} onBusy={setGoogleBusy} />

            <FieldGroup error={!!error}>
                <Field
                    value={email}
                    onChangeText={(v) => {
                        setEmail(v);
                        if (error) setError("");
                    }}
                    placeholder="Email"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    textContentType="username"
                    autoComplete="email"
                    returnKeyType="next"
                    onSubmitEditing={() => passwordRef.current?.focus()}
                    editable={!busy}
                />
                <Field
                    ref={passwordRef}
                    value={password}
                    onChangeText={(v) => {
                        setPassword(v);
                        if (error) setError("");
                    }}
                    placeholder="Password"
                    secure
                    autoCapitalize="none"
                    textContentType="password"
                    autoComplete="current-password"
                    returnKeyType="go"
                    onSubmitEditing={onSubmit}
                    editable={!busy}
                />
            </FieldGroup>
            <Message text={error} />

            <Gap h={12} />
            {/* <TextLink
                title="Forgot password?"
                align="right"
                disabled={busy}
                onPress={() => router.push({ pathname: "/(auth)/forgot", params: isEmail(cleanEmail) ? { email: cleanEmail } : {} })}
            /> */}

            <PrimaryButton title="Sign in" onPress={onSubmit} busy={busy} disabled={googleBusy || appleBusy} />
        </AuthScreen>
    );
}
