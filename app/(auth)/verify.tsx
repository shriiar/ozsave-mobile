// app/(auth)/verify.tsx
//
// Email verification is turned off: people sign in with Google or Apple only. The screen stays as a route
// that sends anyone who lands here (old links, back navigation) to sign-in. The original screen
// is kept below, commented out, so it can be brought back.
import { Redirect } from "expo-router";

export default function Verify() {
    return <Redirect href="/(auth)/login" />;
}

// ----- Original screen -----
// // app/(auth)/verify.tsx
// //
// // Finish sign-up: type (or tap iOS's suggestion of) the 6-digit emailed code. It verifies on its own
// // when the sixth digit goes in. "Resend code" waits a minute between sends.
// import React, { useEffect, useRef, useState } from "react";
// import { Text } from "react-native";
// import { router, useLocalSearchParams } from "expo-router";
// import { useAuth } from "../../src/context/AuthContext";
// import { VerificationApi } from "../../src/modules/verify/api";
// import { clearVerifyCooldown, getVerifyCooldown, setVerifyCooldown } from "../../src/lib/storage";
// import { typography } from "../../src/theme/typography";
// import {
//     AuthHeader,
//     AuthScreen,
//     CodeBoxes,
//     FooterLine,
//     Gap,
//     Message,
//     PrimaryButton,
//     RESEND_WAIT_MS,
//     ResendLine,
//     authError,
//     useAuthTokens,
//     useCountdown,
//     type CodeBoxesHandle,
// } from "../../src/modules/auth/ui";
//
// export default function Verify() {
//     const { email } = useLocalSearchParams<{ email?: string }>();
//     const emailStr = String(email ?? "").trim().toLowerCase();
//     const { loginWithToken } = useAuth();
//     const { T } = useAuthTokens();
//
//     const [code, setCode] = useState("");
//     const [error, setError] = useState("");
//     const [info, setInfo] = useState("");
//     const [verifying, setVerifying] = useState(false);
//     const [resending, setResending] = useState(false);
//     const [resendAt, setResendAt] = useState(0);
//     const secondsLeft = useCountdown(resendAt);
//     const boxes = useRef<CodeBoxesHandle>(null);
//
//     // pick up the wait set at sign-up (or the last resend)
//     useEffect(() => {
//         if (!emailStr) return;
//         getVerifyCooldown(emailStr).then((end) => {
//             if (end > Date.now()) setResendAt(end);
//             else clearVerifyCooldown(emailStr).catch(() => {});
//         });
//     }, [emailStr]);
//
//     async function verify(c = code) {
//         if (c.length !== 6) return setError("Enter the 6-digit code.");
//         if (!emailStr) return setError("We lost your email address. Go back and sign up again.");
//         setVerifying(true);
//         setError("");
//         setInfo("");
//         try {
//             const res = await VerificationApi.verify({ email: emailStr, code: c });
//             const token = (res as any)?.data?.accessToken;
//             if (!token) throw new Error("Couldn't sign you in. Try signing in with your password.");
//             await clearVerifyCooldown(emailStr).catch(() => {});
//             await loginWithToken(token);
//             router.replace("/(user)/dashboard");
//         } catch (err: any) {
//             setError(authError(err, "That code didn't work. Try again."));
//             boxes.current?.clear();
//         } finally {
//             setVerifying(false);
//         }
//     }
//
//     async function resend() {
//         if (!emailStr || secondsLeft > 0) return;
//         setResending(true);
//         setError("");
//         setInfo("");
//         try {
//             await VerificationApi.resend({ email: emailStr });
//             const end = Date.now() + RESEND_WAIT_MS;
//             await setVerifyCooldown(emailStr, end).catch(() => {});
//             setResendAt(end);
//             setInfo("New code sent. Check your inbox and spam folder.");
//             boxes.current?.clear();
//         } catch (err: any) {
//             // The server keeps its own wait between codes: show its countdown instead of an error
//             const wait = Number(String(err?.message ?? "").match(/Wait (\d+) seconds/)?.[1]);
//             if (err?.response?.status === 429 && wait > 0) {
//                 const end = Date.now() + wait * 1000;
//                 await setVerifyCooldown(emailStr, end).catch(() => {});
//                 setResendAt(end);
//             } else {
//                 setError(authError(err, "Couldn't send a new code. Try again."));
//             }
//         } finally {
//             setResending(false);
//         }
//     }
//
//     return (
//         <AuthScreen
//             onBack={() => router.replace("/(auth)/login")}
//             footer={<FooterLine text="Wrong email?" link="Sign up again" onPress={() => router.replace("/(auth)/signup")} />}
//         >
//             <AuthHeader
//                 icon="mail-outline"
//                 soft
//                 title="Check your email"
//                 subtitle={
//                     <>
//                         Enter the 6-digit code we sent to{"\n"}
//                         <Text style={[typography.subheadlineEmphasized, { color: T.text }]}>{emailStr || "your email"}</Text>
//                     </>
//                 }
//             />
//
//             <CodeBoxes
//                 ref={boxes}
//                 value={code}
//                 onChange={(v) => {
//                     setCode(v);
//                     if (error) setError("");
//                 }}
//                 onComplete={(v) => verify(v)}
//                 error={!!error}
//                 disabled={verifying}
//             />
//             <Message text={error} />
//             <Message text={info} kind="info" />
//
//             <Gap h={8} />
//             <PrimaryButton title="Verify" onPress={() => verify()} busy={verifying} disabled={code.length !== 6} />
//             <ResendLine secondsLeft={secondsLeft} busy={resending} onResend={resend} />
//         </AuthScreen>
//     );
// }
