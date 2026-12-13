// app/(auth)/forgot.tsx
//
// Forgot password is turned off: people sign in with Google or Apple only. The screen stays as a route
// that sends anyone who lands here (old links, back navigation) to sign-in. The original screen
// is kept below, commented out, so it can be brought back.
import { Redirect } from "expo-router";

export default function Forgot() {
    return <Redirect href="/(auth)/login" />;
}

// ----- Original screen -----
// // app/(auth)/forgot.tsx
// //
// // Forgot password, in three steps on one screen:
// //   1. email → we send a 6-digit code (the answer is the same whether or not the email has an account)
// //   2. code  → checked as soon as the sixth digit goes in (5 wrong tries ends the code)
// //   3. new password → saved, and you're signed in
// // Back steps back; from the first step it returns to sign in.
// import React, { useRef, useState } from "react";
// import { Text } from "react-native";
// import { router, useLocalSearchParams } from "expo-router";
// import { useAuth } from "../../src/context/AuthContext";
// import { AuthApi } from "../../src/modules/auth/api";
// import { typography } from "../../src/theme/typography";
// import {
//     AuthHeader,
//     AuthScreen,
//     CodeBoxes,
//     Field,
//     FieldGroup,
//     Gap,
//     Message,
//     PasswordRules,
//     PrimaryButton,
//     RESEND_WAIT_MS,
//     ResendLine,
//     authError,
//     isEmail,
//     passwordOk,
//     useAuthTokens,
//     useCountdown,
//     type CodeBoxesHandle,
// } from "../../src/modules/auth/ui";
//
// type Step = "email" | "code" | "password";
//
// export default function ForgotPassword() {
//     const params = useLocalSearchParams<{ email?: string }>();
//     const { loginWithToken } = useAuth();
//     const { T } = useAuthTokens();
//
//     const [step, setStep] = useState<Step>("email");
//     const [email, setEmail] = useState(String(params.email ?? ""));
//     const [code, setCode] = useState("");
//     const [password, setPassword] = useState("");
//     const [busy, setBusy] = useState(false);
//     const [error, setError] = useState("");
//     const [info, setInfo] = useState("");
//     const [resendAt, setResendAt] = useState(0);
//     const secondsLeft = useCountdown(resendAt);
//     const boxes = useRef<CodeBoxesHandle>(null);
//
//     const cleanEmail = email.trim().toLowerCase();
//
//     function go(next: Step) {
//         setError("");
//         setInfo("");
//         setStep(next);
//     }
//
//     function back() {
//         if (busy) return;
//         if (step === "password") return go("code");
//         if (step === "code") {
//             setCode("");
//             return go("email");
//         }
//         router.canGoBack() ? router.back() : router.replace("/(auth)/login");
//     }
//
//     /** Step 1, and "Resend code" on step 2 */
//     async function sendCode() {
//         if (!isEmail(cleanEmail)) return setError("Enter a valid email address.");
//         setBusy(true);
//         setError("");
//         setInfo("");
//         try {
//             const res = await AuthApi.forgotPassword(cleanEmail);
//             setResendAt(Date.now() + (res.data?.resendInSeconds ? res.data.resendInSeconds * 1000 : RESEND_WAIT_MS));
//             setCode("");
//             if (step === "code") {
//                 setInfo("New code sent. Check your inbox and spam folder.");
//                 boxes.current?.clear();
//             } else {
//                 setStep("code");
//             }
//         } catch (err: any) {
//             // asked again too soon: the code from before still works, so carry on to step 2
//             const wait = String(err?.response?.data?.message ?? "").match(/Wait (\d+) seconds/);
//             if (err?.response?.status === 429 && wait) {
//                 setResendAt(Date.now() + Number(wait[1]) * 1000);
//                 if (step === "email") {
//                     setStep("code");
//                     setInfo("We already sent you a code. Use that one, or wait to ask for another.");
//                 } else {
//                     setError(err.response.data.message);
//                 }
//             } else {
//                 setError(authError(err, "Couldn't send the code. Try again."));
//             }
//         } finally {
//             setBusy(false);
//         }
//     }
//
//     /** Step 2 */
//     async function checkCode(c = code) {
//         if (c.length !== 6) return setError("Enter the 6-digit code.");
//         setBusy(true);
//         setError("");
//         setInfo("");
//         try {
//             await AuthApi.checkResetCode(cleanEmail, c);
//             go("password");
//         } catch (err: any) {
//             setError(authError(err, "That code didn't work. Try again."));
//             boxes.current?.clear();
//         } finally {
//             setBusy(false);
//         }
//     }
//
//     /** Step 3 */
//     async function save() {
//         if (!passwordOk(password)) return setError("Your password needs everything on the list below.");
//         setBusy(true);
//         setError("");
//         try {
//             const res = await AuthApi.resetPassword(cleanEmail, code, password);
//             const token = res.data?.accessToken;
//             if (!token) throw new Error("Password changed. Sign in with your new password.");
//             await loginWithToken(token);
//             router.replace("/(user)/dashboard");
//         } catch (err: any) {
//             const msg = authError(err, "Couldn't change your password. Try again.");
//             // the code ran out while choosing a password: start the code step again
//             if (/expired|Too many/i.test(msg)) {
//                 setCode("");
//                 setStep("code");
//             }
//             setError(msg);
//         } finally {
//             setBusy(false);
//         }
//     }
//
//     return (
//         <AuthScreen onBack={back}>
//             {step === "email" ? (
//                 <>
//                     <AuthHeader icon="key-outline" soft title="Reset password" subtitle="Enter your account's email and we'll send you a code." />
//                     <FieldGroup error={!!error}>
//                         <Field
//                             value={email}
//                             onChangeText={(v) => {
//                                 setEmail(v);
//                                 if (error) setError("");
//                             }}
//                             placeholder="Email"
//                             keyboardType="email-address"
//                             autoCapitalize="none"
//                             textContentType="emailAddress"
//                             autoComplete="email"
//                             returnKeyType="send"
//                             onSubmitEditing={sendCode}
//                             autoFocus={!email}
//                             editable={!busy}
//                         />
//                     </FieldGroup>
//                     <Message text={error} />
//                     <PrimaryButton title="Send code" onPress={sendCode} busy={busy} disabled={!isEmail(cleanEmail)} />
//                 </>
//             ) : step === "code" ? (
//                 <>
//                     <AuthHeader
//                         icon="mail-outline"
//                         soft
//                         title="Check your email"
//                         subtitle={
//                             <>
//                                 If there's an account for{"\n"}
//                                 <Text style={[typography.subheadlineEmphasized, { color: T.text }]}>{cleanEmail}</Text>
//                                 {"\n"}you'll get a 6-digit code. It works for 10 minutes.
//                             </>
//                         }
//                     />
//                     <CodeBoxes
//                         ref={boxes}
//                         value={code}
//                         onChange={(v) => {
//                             setCode(v);
//                             if (error) setError("");
//                         }}
//                         onComplete={(v) => checkCode(v)}
//                         error={!!error}
//                         disabled={busy}
//                     />
//                     <Message text={error} />
//                     <Message text={info} kind="info" />
//                     <Gap h={8} />
//                     <PrimaryButton title="Continue" onPress={() => checkCode()} busy={busy} disabled={code.length !== 6} />
//                     <ResendLine secondsLeft={secondsLeft} onResend={sendCode} />
//                 </>
//             ) : (
//                 <>
//                     <AuthHeader icon="lock-closed-outline" soft title="New password" subtitle="Choose a new password for your account." />
//                     <FieldGroup error={!!error}>
//                         <Field
//                             value={password}
//                             onChangeText={(v) => {
//                                 setPassword(v);
//                                 if (error) setError("");
//                             }}
//                             placeholder="New password"
//                             secure
//                             autoCapitalize="none"
//                             textContentType="newPassword"
//                             autoComplete="new-password"
//                             passwordRules="minlength: 6; required: lower; required: upper; required: digit;"
//                             returnKeyType="done"
//                             onSubmitEditing={save}
//                             autoFocus
//                             editable={!busy}
//                         />
//                     </FieldGroup>
//                     <Message text={error} />
//                     <PasswordRules password={password} />
//                     <PrimaryButton title="Save and sign in" onPress={save} busy={busy} disabled={!passwordOk(password)} />
//                 </>
//             )}
//         </AuthScreen>
//     );
// }
