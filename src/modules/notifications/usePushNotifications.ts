// src/modules/notifications/usePushNotifications.ts
// Used once, in the signed-in tabs: registers this phone, refreshes data when a push arrives,
// and opens the right tab when one is tapped.
import { useEffect, useRef } from "react";
import { router } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../../context/AuthContext";
import { listen, registerForPush, routeFor, setUpForegroundDisplay } from "./push";

setUpForegroundDisplay();

export function usePushNotifications() {
    const { user, refreshUser } = useAuth();
    const queryClient = useQueryClient();
    const userId = (user as any)?._id as string | undefined;
    const enabled = (user as any)?.notificationsEnabled !== false;
    const registeredFor = useRef<string | null>(null);

    // Signed in with notifications on: ask once, then keep the server's token current
    useEffect(() => {
        if (!userId || !enabled || registeredFor.current === userId) return;
        registeredFor.current = userId;
        registerForPush({ ask: true });
    }, [userId, enabled]);

    const refreshUserRef = useRef(refreshUser);
    refreshUserRef.current = refreshUser;

    useEffect(() => {
        if (!userId) return;
        const freshen = (data: any) => {
            // what changed is someone else's doing: re-read it
            queryClient.invalidateQueries();
            if (data?.type === "house") refreshUserRef.current().catch(() => {});
        };
        return listen(freshen, (data) => {
            freshen(data);
            const to = routeFor(data);
            if (to) router.navigate(to as any);
        });
    }, [userId, queryClient]);
}
