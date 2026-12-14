// src/components/LargeTitleHeader.tsx
// The glass header every tab shares. It starts tall (a large title, a subtitle, round buttons) and folds to
// one line as the list scrolls down, then grows back as you scroll up to the top, like iOS large titles.
// It follows the scroll position, so it moves with your finger rather than snapping.
//
// Glass rule: never animate opacity on anything that contains a GlassView (it breaks the glass on
// iOS 26.1+). Only text and the extra row (which has no glass) fade; the buttons only change size.
import React, { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { GlassView } from "expo-glass-effect";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
    Extrapolation,
    interpolate,
    interpolateColor,
    useAnimatedStyle,
    useSharedValue,
    withSpring,
    withTiming,
    type SharedValue,
} from "react-native-reanimated";
import { accentColor } from "../theme/accent";

const AnimatedGlass = Animated.createAnimatedComponent(GlassView);

/** How far the list scrolls before the header is fully folded */
const FOLD = 44;

export type HeaderAction = {
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    onPress: () => void;
    /** The orange one (Add) */
    primary?: boolean;
    disabled?: boolean;
};

export function LargeTitleHeader({
    title,
    subtitle,
    scrollY,
    isDark,
    actions = [],
    mode = "title",
    subtitleKey,
    subtitleFrom = 0,
    onHeight,
    children,
}: {
    title: string;
    subtitle: string;
    scrollY: SharedValue<number>;
    isDark: boolean;
    actions?: HeaderAction[];
    /** "title": the title shrinks and the subtitle folds away (lists).
     *  "subtitle": the title folds away and the subtitle becomes the title (Dashboard dates). */
    mode?: "title" | "subtitle";
    /** When this changes, the subtitle slides in from `subtitleFrom` (-1 left, 1 right) */
    subtitleKey?: string;
    subtitleFrom?: number;
    /** The header's full (unfolded) height, for the list's top padding */
    onHeight?: (h: number) => void;
    /** An extra row under the title (the Dashboard's period switch); it folds away */
    children?: React.ReactNode;
}) {
    const insets = useSafeAreaInsets();
    const textPrimary = isDark ? "rgba(255,255,255,0.92)" : "#0F172A";
    const textMuted = isDark ? "rgba(148,163,184,0.95)" : "#64748B";


    // --- title / subtitle ------------------------------------------------------------------------
    const titleStyle = useAnimatedStyle(() => {
        const p = interpolate(scrollY.value, [0, FOLD], [0, 1], Extrapolation.CLAMP);
        if (mode === "subtitle") return { height: interpolate(p, [0, 1], [34, 0]), opacity: 1 - Math.min(1, p * 1.6) };
        return { fontSize: interpolate(p, [0, 1], [28, 17]), lineHeight: interpolate(p, [0, 1], [34, 22]) };
    });

    const slideX = useSharedValue(0);
    const slideFade = useSharedValue(1);
    const lastKey = React.useRef(subtitleKey);
    useEffect(() => {
        if (lastKey.current === subtitleKey) return;
        lastKey.current = subtitleKey;
        if (!subtitleFrom) return;
        slideX.value = subtitleFrom * 24;
        slideFade.value = 0;
        slideX.value = withSpring(0, { damping: 20, mass: 0.6, stiffness: 260 });
        slideFade.value = withTiming(1, { duration: 160 });
    }, [subtitleKey, subtitleFrom, slideX, slideFade]);

    const subtitleStyle = useAnimatedStyle(() => {
        const p = interpolate(scrollY.value, [0, FOLD], [0, 1], Extrapolation.CLAMP);
        if (mode === "subtitle") {
            return {
                fontSize: interpolate(p, [0, 1], [13, 17]),
                lineHeight: interpolate(p, [0, 1], [18, 22]),
                color: interpolateColor(p, [0, 1], [textMuted, textPrimary]),
                opacity: slideFade.value,
                transform: [{ translateX: slideX.value }],
            };
        }
        return {
            height: interpolate(p, [0, 1], [18, 0]),
            marginTop: interpolate(p, [0, 1], [2, 0]),
            opacity: Math.min(slideFade.value, 1 - Math.min(1, p * 1.6)),
            transform: [{ translateX: slideX.value }],
        };
    });

    // --- buttons ---------------------------------------------------------------------------------
    const btnStyle = useAnimatedStyle(() => {
        const s = interpolate(scrollY.value, [0, FOLD], [36, 30], Extrapolation.CLAMP);
        return { width: s, height: s, borderRadius: s / 2 };
    });

    // --- the extra row (Dashboard's period switch) -----------------------------------------------
    const extraH = useSharedValue(0);
    const extraStyle = useAnimatedStyle(() => {
        const p = interpolate(scrollY.value, [0, FOLD], [0, 1], Extrapolation.CLAMP);
        if (p <= 0 || extraH.value <= 0) return {};
        return {
            height: extraH.value * (1 - p),
            marginTop: interpolate(p, [0, 1], [10, 0]),
            opacity: 1 - Math.min(1, p * 1.6),
            overflow: "hidden",
        };
    });

    // The slab itself: full width at the top, then it lifts off the edges into a floating pill like
    // the tab bar (only size, position and corners change, never opacity, so the glass stays intact)
    const slabStyle = useAnimatedStyle(() => {
        const p = interpolate(scrollY.value, [0, FOLD], [0, 1], Extrapolation.CLAMP);
        return {
            top: interpolate(p, [0, 1], [0, insets.top + 2]),
            left: interpolate(p, [0, 1], [0, 14]),
            right: interpolate(p, [0, 1], [0, 14]),
            paddingTop: interpolate(p, [0, 1], [insets.top + 6, 7]),
            paddingBottom: interpolate(p, [0, 1], [10, 7]),
            paddingHorizontal: interpolate(p, [0, 1], [18, 16]),
            borderRadius: interpolate(p, [0, 1], [18, 26]),
        };
    });

    // Report the unfolded height only: the list's padding must not follow the fold, or it would jump
    const maxH = React.useRef(0);

    return (
        <AnimatedGlass
            colorScheme={isDark ? "dark" : "light"}
            onLayout={(e) => {
                const h = Math.ceil(e.nativeEvent.layout.height);
                if (h > maxH.current) {
                    maxH.current = h;
                    onHeight?.(h);
                }
            }}
            style={[styles.header, { paddingTop: insets.top + 6 }, slabStyle]}
        >
            <View style={styles.row}>
                <View style={{ flex: 1 }} accessibilityRole="header">
                    <Animated.Text
                        numberOfLines={1}
                        style={[styles.title, { color: textPrimary }, titleStyle]}
                    >
                        {title}
                    </Animated.Text>
                    <Animated.Text numberOfLines={1} style={[styles.subtitle, { color: textMuted }, subtitleStyle]}>
                        {subtitle}
                    </Animated.Text>
                </View>

                {actions.map((a) => (
                    <Pressable
                        key={a.label}
                        onPress={a.onPress}
                        disabled={a.disabled}
                        hitSlop={6}
                        accessibilityRole="button"
                        accessibilityLabel={a.label}
                        accessibilityState={{ disabled: !!a.disabled }}
                        style={({ pressed }) => [{ opacity: a.disabled ? 0.3 : pressed ? 0.7 : 1 }]}
                    >
                        <Animated.View style={btnStyle}>
                            <GlassView
                                isInteractive
                                tintColor={a.primary ? accentColor(isDark) : undefined}
                                colorScheme={isDark ? "dark" : "light"}
                                style={styles.btnGlass}
                            >
                                <Ionicons name={a.icon} size={a.primary ? 20 : 18} color={a.primary ? "#fff" : textPrimary} />
                            </GlassView>
                        </Animated.View>
                    </Pressable>
                ))}
            </View>

            {children ? (
                <Animated.View style={[{ marginTop: 10 }, extraStyle]}>
                    <View
                        onLayout={(e) => {
                            // This inner view always keeps its natural height (the outer one clips it)
                            if (e.nativeEvent.layout.height > 0) extraH.value = e.nativeEvent.layout.height;
                        }}
                    >
                        {children}
                    </View>
                </Animated.View>
            ) : null}
        </AnimatedGlass>
    );
}

const styles = StyleSheet.create({
    header: {
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        zIndex: 20,
        paddingHorizontal: 18,
        paddingBottom: 10,
        borderRadius: 18,
    },
    row: { flexDirection: "row", alignItems: "center", gap: 10 },
    title: { fontSize: 28, fontWeight: "700", lineHeight: 34, letterSpacing: 0.2 },
    subtitle: { fontSize: 13, fontWeight: "400", lineHeight: 18, marginTop: 2 },
    btnGlass: { flex: 1, borderRadius: 999, alignItems: "center", justifyContent: "center", overflow: "hidden" },
});
