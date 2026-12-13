// src/modules/auth/google.ts
// Google sign-in: shows Google's account picker and returns the ID token the server checks.
// Safe everywhere: in Expo Go, in an app build without the native module, or before the
// client IDs are set, `googleAvailable` is false and the button isn't shown.
import { Platform } from "react-native";

let G: typeof import("@react-native-google-signin/google-signin") | null = null;
try {
    G = require("@react-native-google-signin/google-signin");
} catch {
    G = null;
}

// OAuth client IDs from Google Cloud (public, not secrets). The web one is the token's audience.
const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
const IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;

export const googleAvailable = !!G && !!WEB_CLIENT_ID && (Platform.OS !== "ios" || !!IOS_CLIENT_ID);

const FAILED = "Couldn't sign in with Google. Try again.";
let configured = false;

function configure() {
    if (configured || !G) return;
    G.GoogleSignin.configure({ webClientId: WEB_CLIENT_ID, iosClientId: IOS_CLIENT_ID });
    configured = true;
}

/** Google's ID token, or null if the person closed the picker. Throws a message fit to show. */
export async function getGoogleIdToken(): Promise<string | null> {
    if (!googleAvailable || !G) throw new Error("Google sign-in isn't available in this version of the app.");
    configure();
    try {
        if (Platform.OS === "android") await G.GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
        const res = await G.GoogleSignin.signIn();
        if (res.type !== "success") return null;
        if (!res.data.idToken) throw new Error(FAILED);
        return res.data.idToken;
    } catch (err: any) {
        if (G.isErrorWithCode(err)) {
            if (err.code === G.statusCodes.SIGN_IN_CANCELLED || err.code === G.statusCodes.IN_PROGRESS) return null;
            if (err.code === G.statusCodes.PLAY_SERVICES_NOT_AVAILABLE) throw new Error("Google sign-in needs Google Play services on this phone.");
        }
        throw new Error(FAILED);
    }
}

/** Forget the Google account on this phone, so the next sign-in shows the picker again. */
export async function googleSignOut() {
    if (!googleAvailable || !G) return;
    try {
        configure();
        await G.GoogleSignin.signOut();
    } catch {
        // nothing to undo
    }
}
