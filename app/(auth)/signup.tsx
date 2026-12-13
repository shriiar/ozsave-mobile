// app/(auth)/signup.tsx
//
// Sign-up is turned off: people sign in with Google or Apple only. The screen stays as a route
// that sends anyone who lands here (old links, back navigation) to sign-in. The original screen
// is kept below, commented out, so it can be brought back.
import { Redirect } from "expo-router";

export default function Signup() {
    return <Redirect href="/(auth)/login" />;
}

// ----- Original screen -----
// // app/(auth)/signup.tsx
// //
// // Create an account, in the app's grouped style. The password rules tick off as you type; after
// // signing up, the verify screen takes the emailed code.
// import React, { useRef, useState } from "react";
// import { TextInput } from "react-native";
// import { router } from "expo-router";
// import { useAuth } from "../../src/context/AuthContext";
// import { setVerifyCooldown } from "../../src/lib/storage";
// import {
//     AuthHeader,
//     AuthScreen,
//     Field,
//     FieldGroup,
//     FooterLine,
//     Message,
//     PasswordRules,
//     PrimaryButton,
//     RESEND_WAIT_MS,
//     authError,
//     isEmail,
//     passwordOk,
// } from "../../src/modules/auth/ui";
// import { GoogleSignInButton } from "../../src/modules/auth/GoogleSignInButton";
//
// export default function Signup() {
//     const { signup } = useAuth();
//     const [name, setName] = useState("");
//     const [email, setEmail] = useState("");
//     const [password, setPassword] = useState("");
//     const [busy, setBusy] = useState(false);
//     const [error, setError] = useState("");
//     const [googleBusy, setGoogleBusy] = useState(false);
//     const emailRef = useRef<TextInput>(null);
//     const passwordRef = useRef<TextInput>(null);
//
//     const cleanEmail = email.trim().toLowerCase();
//     const ready = name.trim().length > 0 && isEmail(cleanEmail) && passwordOk(password);
//
//     function edit(set: (v: string) => void) {
//         return (v: string) => {
//             set(v);
//             if (error) setError("");
//         };
//     }
//
//     async function onSubmit() {
//         if (!name.trim()) return setError("Enter your name.");
//         if (!isEmail(cleanEmail)) return setError("Enter a valid email address.");
//         if (!passwordOk(password)) return setError("Your password needs everything on the list below.");
//         setBusy(true);
//         setError("");
//         try {
//             await signup(name.trim(), cleanEmail, password);
//             setVerifyCooldown(cleanEmail, Date.now() + RESEND_WAIT_MS).catch(() => {});
//             router.replace({ pathname: "/(auth)/verify", params: { email: cleanEmail } });
//         } catch (err: any) {
//             setError(authError(err, "Couldn't create your account. Try again."));
//         } finally {
//             setBusy(false);
//         }
//     }
//
//     return (
//         <AuthScreen
//             onBack={() => !busy && (router.canGoBack() ? router.back() : router.replace("/(auth)/login"))}
//             footer={<FooterLine text="Have an account?" link="Sign in" onPress={() => !busy && router.replace("/(auth)/login")} />}
//         >
//             <AuthHeader icon="logo" title="Create account" subtitle="Track your money. Split costs when you want to." />
//
//             <GoogleSignInButton disabled={busy} onBusy={setGoogleBusy} />
//
//             <FieldGroup error={!!error}>
//                 <Field
//                     value={name}
//                     onChangeText={edit(setName)}
//                     placeholder="Name"
//                     autoCapitalize="words"
//                     textContentType="name"
//                     autoComplete="name"
//                     returnKeyType="next"
//                     onSubmitEditing={() => emailRef.current?.focus()}
//                     editable={!busy}
//                 />
//                 <Field
//                     ref={emailRef}
//                     value={email}
//                     onChangeText={edit(setEmail)}
//                     placeholder="Email"
//                     keyboardType="email-address"
//                     autoCapitalize="none"
//                     textContentType="emailAddress"
//                     autoComplete="email"
//                     returnKeyType="next"
//                     onSubmitEditing={() => passwordRef.current?.focus()}
//                     editable={!busy}
//                 />
//                 <Field
//                     ref={passwordRef}
//                     value={password}
//                     onChangeText={edit(setPassword)}
//                     placeholder="Password"
//                     secure
//                     autoCapitalize="none"
//                     textContentType="newPassword"
//                     autoComplete="new-password"
//                     passwordRules="minlength: 6; required: lower; required: upper; required: digit;"
//                     returnKeyType="go"
//                     onSubmitEditing={onSubmit}
//                     editable={!busy}
//                 />
//             </FieldGroup>
//             <Message text={error} />
//             <PasswordRules password={password} />
//
//             <PrimaryButton title="Create account" onPress={onSubmit} busy={busy} disabled={!ready || googleBusy} />
//         </AuthScreen>
//     );
// }
