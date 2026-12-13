// src/modules/notifications/NotificationsToggle.tsx
// Profile's one Notifications switch. Saved on the server (it decides who gets pushes), so it
// follows the account to every phone.
import React, { useEffect, useState } from "react";
import { Alert, Linking, Platform, Switch } from "react-native";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import { NotificationsApi, registerForPush } from "./push";

export function NotificationsToggle() {
    const { user, refreshUser } = useAuth();
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const serverValue = (user as any)?.notificationsEnabled !== false;
    const [on, setOn] = useState(serverValue);
    const [busy, setBusy] = useState(false);

    useEffect(() => setOn(serverValue), [serverValue]);

    async function change(next: boolean) {
        setOn(next);
        setBusy(true);
        try {
            await NotificationsApi.setEnabled(next);
            if (next) {
                const state = await registerForPush({ ask: true });
                if (state === "denied") {
                    Alert.alert(
                        "Notifications are off for OzSave",
                        "Turn them on in your phone's Settings to get them here.",
                        [
                            { text: "Not now", style: "cancel" },
                            { text: "Open Settings", onPress: () => Linking.openSettings().catch(() => {}) },
                        ],
                    );
                }
            }
            await refreshUser();
        } catch (err: any) {
            setOn(!next);
            Alert.alert("Couldn't save", err?.message || "Check your connection and try again.");
        } finally {
            setBusy(false);
        }
    }

    return (
        <Switch
            value={on}
            disabled={busy}
            onValueChange={change}
            trackColor={Platform.OS === "ios" ? undefined : { false: "#767577", true: "#4F46E5" }}
            ios_backgroundColor={isDark ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.12)"}
        />
    );
}
