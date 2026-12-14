// src/modules/auth/lastUsed.ts
// Which way you last signed in on this phone (Apple or Google), so the sign-in screen can mark it
// "Last used". It's only the provider's name, nothing about the account, and it stays after you sign
// out: that's when it's useful.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";

export type SignInMethod = "apple" | "google";

const KEY = "ozsave.lastSignInMethod";

export async function saveLastSignIn(method: SignInMethod) {
    try {
        await AsyncStorage.setItem(KEY, method);
    } catch {
        // Only a convenience; signing in still worked
    }
}

export function useLastSignIn(): SignInMethod | null {
    const [method, setMethod] = useState<SignInMethod | null>(null);
    useEffect(() => {
        let alive = true;
        AsyncStorage.getItem(KEY)
            .then((v) => alive && (v === "apple" || v === "google") && setMethod(v))
            .catch(() => {});
        return () => {
            alive = false;
        };
    }, []);
    return method;
}
