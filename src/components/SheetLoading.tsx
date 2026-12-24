// src/components/SheetLoading.tsx
// What an edit sheet shows while it fetches. Most loads finish while the sheet is still sliding up, so
// nothing is shown for the first moment (no spinner that flicks on and off); only a slow load fades in a
// quiet spinner. The form then fades in with the Dashboard's ease (see SheetFormFade).
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { EASE, MOVE_MS } from "../modules/dashboard/components/period/motion";
import { typography } from "../theme/typography";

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
