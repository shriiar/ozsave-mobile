// src/modules/notifications/push.ts
// Push notifications: register this phone with the server, forget it on sign-out, and open the right
// tab when one is tapped. Every call is safe to make anywhere: on a simulator, without permission,
// or in an app build without the native module, it quietly does nothing.
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import Constants from "expo-constants";
import { apiRequest } from "../../lib/api";

// Loaded lazily: an older app build without the native module must not crash on import
let N: typeof import("expo-notifications") | null = null;
let Device: typeof import("expo-device") | null = null;
try {
    N = require("expo-notifications");
    Device = require("expo-device");
} catch {
    N = null;
}

const TOKEN_KEY = "ozsave_push_token";

export const NotificationsApi = {
    saveToken: (token: string) => apiRequest("PUT", "/notifications/token", { token, platform: Platform.OS }),
    removeToken: (token: string) => apiRequest("PUT", "/notifications/token/remove", { token }),
    setEnabled: (enabled: boolean) => apiRequest("PUT", "/notifications/settings", { enabled }),
};

/** Show pushes as banners even while the app is open */
export function setUpForegroundDisplay() {
    try {
        N?.setNotificationHandler({
            handleNotification: async () => ({
                shouldShowBanner: true,
                shouldShowList: true,
                shouldPlaySound: true,
                shouldSetBadge: false,
            }),
        });
    } catch {
        // no native module in this build
    }
}

export type PermissionState = "granted" | "denied" | "undetermined" | "unavailable";

export async function permissionState(): Promise<PermissionState> {
    try {
        if (!N) return "unavailable";
        const { status } = await N.getPermissionsAsync();
        return status as PermissionState;
    } catch {
        return "unavailable";
    }
}

/**
 * Ask (only the first time) and send this phone's token to the server.
 * `ask: false` registers only if permission was already given.
 */
export async function registerForPush({ ask }: { ask: boolean }): Promise<PermissionState> {
    try {
        if (!N) return "unavailable";
        if (Platform.OS === "android") {
            await N.setNotificationChannelAsync("default", { name: "Costs, bills and house", importance: N.AndroidImportance.HIGH });
        }
        let { status } = await N.getPermissionsAsync();
        if (status === "undetermined" && ask) status = (await N.requestPermissionsAsync()).status;
        if (status !== "granted") return status as PermissionState;
        // a simulator can show notifications but can't get a push token
        if (!Device?.isDevice) return "granted";

        const projectId = (Constants.expoConfig?.extra as any)?.eas?.projectId ?? (Constants as any).easConfig?.projectId;
        const { data: token } = await N.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
        await NotificationsApi.saveToken(token);
        await SecureStore.setItemAsync(TOKEN_KEY, token);
        return "granted";
    } catch {
        // e.g. this build can't get a push token yet; the app works the same without it
        return "unavailable";
    }
}

/** Signing out: stop this phone getting the account's pushes. Never blocks sign-out. */
export async function unregisterPush() {
    try {
        const token = await SecureStore.getItemAsync(TOKEN_KEY);
        if (!token) return;
        await SecureStore.deleteItemAsync(TOKEN_KEY);
        await Promise.race([NotificationsApi.removeToken(token), new Promise((r) => setTimeout(r, 3000))]);
    } catch {
        // signed out anyway
    }
}

/** Where a tapped notification should take you */
export function routeFor(data: any): string | null {
    switch (data?.type) {
        case "cost":
        case "costs":
            return "/(user)/cost";
        case "bill":
        case "bills":
            return "/(user)/billing";
        case "house":
        case "house-requests":
            return "/(user)/profile";
        case "settlement":
        case "loan": // loans have their own card on the Dashboard
            return "/(user)/dashboard";
        case "income-confirm": // "Did your Woolworths pay arrive?": the card is at the top of Income
            return "/(user)/income";
        default:
            return null;
    }
}

/** Listen for pushes: `onReceive` when one arrives, `onOpen` when one is tapped (also the one that opened the app) */
export function listen(onReceive: (data: any) => void, onOpen: (data: any) => void) {
    if (!N) return () => {};
    const subs: { remove(): void }[] = [];
    try {
        subs.push(N.addNotificationReceivedListener((n) => onReceive(n.request.content.data)));
        subs.push(N.addNotificationResponseReceivedListener((r) => onOpen(r.notification.request.content.data)));
        N.getLastNotificationResponseAsync()
            .then((r) => {
                if (r) {
                    onOpen(r.notification.request.content.data);
                    N?.clearLastNotificationResponseAsync?.().catch(() => {});
                }
            })
            .catch(() => {});
    } catch {
        // no native module in this build
    }
    return () => subs.forEach((s) => s.remove());
}
