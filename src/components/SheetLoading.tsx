// src/components/SheetLoading.tsx
// What an edit sheet shows while it fetches. Most loads finish while the sheet is still sliding up, so
// nothing is shown for the first moment (no spinner that flicks on and off); only a slow load fades in a
// quiet spinner. The form then fades in with the Dashboard's ease (see SheetFormFade).
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { EASE, MOVE_MS } from "../modules/dashboard/components/period/motion";
import { typography } from "../theme/typography";
import { useIsOnline } from "../lib/connection";
import { Ionicons } from "./Icon";

const SHOW_AFTER_MS = 350;

export function SheetLoading({ label, color, textColor }: { label: string; color: string; textColor: string }) {
    const [show, setShow] = useState(false);
    useEffect(() => {
        const t = setTimeout(() => setShow(true), SHOW_AFTER_MS);
        return () => clearTimeout(t);
    }, []);
    return (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }} accessibilityLabel={label}>
            {show ? (
                <Animated.View entering={FadeIn.duration(MOVE_MS).easing(EASE)} style={{ alignItems: "center", gap: 10 }}>
                    <ActivityIndicator color={color} />
                    <Text style={[typography.footnote, { color: textColor }]}>{label}</Text>
                </Animated.View>
            ) : null}
        </View>
    );
}

/** The loaded form easing in, instead of popping in all at once */
export function SheetFormFade({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
    return (
        <Animated.View entering={FadeIn.duration(MOVE_MS).easing(EASE)} style={[{ flex: 1 }, style]}>
            {children}
        </Animated.View>
    );
}

/**
 * What an edit sheet shows when it couldn't load its item (instead of spinning forever). With no internet
 * it says so; it loads by itself once the internet is back (React Query reloads on reconnect), and Try
 * again asks straight away.
 */
export function SheetLoadFailed({ what, onRetry, retrying, accent, textColor }: { what: string; onRetry: () => void; retrying?: boolean; accent: string; textColor: string }) {
    const online = useIsOnline();
    return (
        <Animated.View entering={FadeIn.duration(MOVE_MS).easing(EASE)} style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 32 }}>
            <Ionicons name={online ? "alert-circle-outline" : "cloud-offline-outline"} size={28} color={textColor} />
            <Text style={[typography.subheadline, { color: textColor, textAlign: "center" }]}>
                {online ? `Couldn't load this ${what}.` : `No internet. This ${what} will load when you're back online.`}
            </Text>
            <Pressable onPress={onRetry} disabled={retrying} hitSlop={10} accessibilityRole="button" style={{ marginTop: 4, minHeight: 28, justifyContent: "center" }}>
                {retrying ? <ActivityIndicator color={accent} /> : <Text style={[typography.subheadlineEmphasized, { color: accent }]}>Try again</Text>}
            </Pressable>
        </Animated.View>
    );
}
