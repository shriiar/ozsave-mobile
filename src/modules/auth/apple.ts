// src/modules/auth/apple.ts
// Sign in with Apple: shows Apple's sheet and returns the identity token the server checks.
// iPhone only; on Android or a build without the native module, `appleSignInAvailable` is false
// and the button isn't shown.
import { Platform } from "react-native";

let A: typeof import("expo-apple-authentication") | null = null;
try {
    A = Platform.OS === "ios" ? require("expo-apple-authentication") : null;
} catch {
    A = null;
}

const FAILED = "Couldn't sign in with Apple. Try again.";

export async function appleSignInAvailable(): Promise<boolean> {
    if (!A) return false;
    try {
        return await A.isAvailableAsync();
    } catch {
        return false;
    }
}

/**
 * Apple's identity token plus the name, or null if the person closed the sheet. Apple shares the
 * name only the first time someone signs in to this app, so it's sent along for the server to keep.
 */
export async function getAppleCredential(): Promise<{ identityToken: string; name?: string } | null> {
    if (!A) throw new Error(FAILED);
    try {
        const cred = await A.signInAsync({
            requestedScopes: [A.AppleAuthenticationScope.FULL_NAME, A.AppleAuthenticationScope.EMAIL],
        });
        if (!cred.identityToken) throw new Error(FAILED);
        const name = [cred.fullName?.givenName, cred.fullName?.familyName].filter(Boolean).join(" ").trim();
        return { identityToken: cred.identityToken, name: name || undefined };
    } catch (err: any) {
        // "Unknown" is what Apple returns when someone closes its own "sign in to your Apple Account"
        // prompt; Apple has already explained, so treat it like closing the sheet.
        if (err?.code === "ERR_REQUEST_CANCELED" || err?.code === "ERR_REQUEST_UNKNOWN") return null;
        throw new Error(FAILED);
    }
}

/**
 * A one-time code from Apple's sheet, used when deleting the account so the server can revoke this
 * app's Sign in with Apple. Null if the person closed the sheet.
 */
export async function getAppleAuthorizationCode(): Promise<string | null> {
    if (!A) throw new Error(FAILED);
    try {
        const cred = await A.signInAsync({ requestedScopes: [] });
        if (!cred.authorizationCode) throw new Error(FAILED);
        return cred.authorizationCode;
    } catch (err: any) {
        if (err?.code === "ERR_REQUEST_CANCELED" || err?.code === "ERR_REQUEST_UNKNOWN") return null;
        throw new Error(FAILED);
    }
}

export { A as AppleAuthentication };
