// src/components/LargeTitleHeader.tsx
// The glass header every tab shares: a large title, a subtitle, and round glass buttons. It stays the same
// size while the page scrolls under it, except where a page passes `compact` (from useHeaderFold): then, as
// you scroll down, the extra row under the title folds up (the Dashboard), or the subtitle does on pages
// without one (Costs, Income, Bills). The top, title and buttons stay as they are.
//
// A page opened inside a tab (Goals) passes `backLabel`: the same glass bar, as one row with a round
// back arrow on the left (read out as "Back to Dashboard"), the title in the middle (beside the arrow
// when it won't fit there) and the buttons on the right.
//
// Glass rule: never animate opacity on anything that contains a GlassView (it breaks the glass on
// iOS 26.1+). Only the subtitle text fades when it slides.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { GlassView } from "./Glass";
import { Ionicons } from "@/src/components/Icon";
import { initialWindowMetrics, useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { Extrapolation, FadeOut, ZoomIn, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from "react-native-reanimated";
import { accentColor } from "../theme/accent";
import { typography } from "../theme/typography";

/**
 * The top safe area, right from the first frame. A tab's screen is built the first time you open it,
 * and for a moment its safe area can read 0, which made the header drop into place. The window's own
 * value is known at launch and doesn't change on iPhone, so use it until the live one arrives.
 */
export function useSafeTop() {
    const insets = useSafeAreaInsets();
    return Math.max(insets.top, initialWindowMetrics?.insets.top ?? 0);
}

/**
 * The home bar's space at the bottom, the same on every frame. A tab's live bottom inset grows by the tab
 * bar's height a frame after it first shows (34 → 83), which made a centred empty page jump up on the first
 * visit. Pages add the tab bar's room themselves, so only the home bar is wanted here.
 */
export function useSafeBottom() {
    const insets = useSafeAreaInsets();
    return initialWindowMetrics?.insets.bottom ?? insets.bottom;
}

/** The header's height before it's measured, so the page's top space starts right instead of jumping.
 *  Title row (34 + 2 + 18), padding (6 above the title, 10 below); `extra` is a row under it plus its gap. */
export function headerHeightEstimate(safeTop: number, extra = 0) {
    return Math.ceil(safeTop + 6 + 54 + 10 + extra);
}

/** The same for a header with a back button: one row, as tall as its buttons (36) */
export function backHeaderHeightEstimate(safeTop: number) {
    return Math.ceil(safeTop + 6 + 36 + 10);
}

/**
 * Folds the header while you scroll down and brings it back when you scroll up or reach the top.
 * Pass `compact` to LargeTitleHeader and call `onScroll` from the page's scroll view.
 * The spring may overshoot a little, so the glass settles with a small bounce.
 */
export function useHeaderFold() {
    const compact = useSharedValue(0);
    const target = useRef(0);
    const lastY = useRef(0);
    const travel = useRef(0); // how far you've moved the same way since the last change of direction
    const onScroll = useCallback(
        (e: { nativeEvent: { contentOffset: { y: number } } }) => {
            const set = (to: number) => {
                if (target.current === to) return;
                target.current = to;
                compact.value = withSpring(to, { damping: 11, stiffness: 260, mass: 0.7 });
            };
            const y = e.nativeEvent.contentOffset.y;
            const dy = y - lastY.current;
            lastY.current = y;
            if (y <= 24) {
                travel.current = 0;
                set(0);
                return;
            }
            travel.current = Math.sign(dy) === Math.sign(travel.current) ? travel.current + dy : dy;
            if (travel.current > 12) set(1);
            else if (travel.current < -40) set(0);
        },
        [compact]
    );
    /** Take this scroll position as the starting point without folding or unfolding (for moves the
     *  page made by itself, such as keeping a card in place while cards above it change size) */
    const resync = useCallback((y: number) => {
        lastY.current = y;
        travel.current = 0;
    }, []);
    /** Whether the header is folded or folding (where it's heading, not where the spring is now) */
    const isFolded = useCallback(() => target.current === 1, []);
    return { compact, onScroll, resync, isFolded };
}

export type HeaderAction = {
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    onPress: () => void;
    /** The orange one (Add) */
    primary?: boolean;
    /** Turned on (a filter that's hiding things): an orange icon with a small dot on the button */
    active?: boolean;
    disabled?: boolean;
};

export function LargeTitleHeader({
    title,
    subtitle,
    isDark,
    actions = [],
    subtitleKey,
    subtitleFrom = 0,
    onHeight,
    compact,
    backLabel,
    onBack,
    children,
}: {
    title: string;
    /** Not shown next to a back button */
    subtitle?: string;
    isDark: boolean;
    actions?: HeaderAction[];
    /** When this changes, the subtitle slides in from `subtitleFrom` (-1 left, 1 right) */
    subtitleKey?: string;
    subtitleFrom?: number;
    /** The header's height, for the page's top padding */
    onHeight?: (h: number) => void;
    /** 0 = full size, 1 = the smaller header while scrolled down. The page keeps its top space for the full size. */
    compact?: SharedValue<number>;
    /** The page `onBack` goes to. Puts a back button on the left and the title in the middle. */
    backLabel?: string;
    onBack?: () => void;
    /** An extra row under the title (the Dashboard's period switch); it folds away when compact */
    children?: React.ReactNode;
}) {
    const safeTop = useSafeTop();
    // Back-button pages: the title is centred on the screen when it fits between the buttons, and moves into
    // the space beside the back button when it doesn't (narrower phones, longer titles), like iOS does
    const [rowW, setRowW] = useState(0);
    const [backW, setBackW] = useState(0);
    const [titleW, setTitleW] = useState(0);
    const measured = rowW > 0 && backW > 0 && titleW > 0;
    const leftSide = backW + GAP;
    const rightSide = actions.length * (BTN + GAP);
    const side = Math.max(leftSide, rightSide);
    const titlePad = titleW + 2 * side <= rowW ? { paddingLeft: side, paddingRight: side } : { paddingLeft: leftSide, paddingRight: rightSide };
    const textPrimary = isDark ? "#FFFFFF" : "#000000";
    const textMuted = isDark ? "rgba(235,235,245,0.6)" : "rgba(60,60,67,0.6)";

    // The Dashboard's dates slide in from the side you moved to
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

    // Compact: the extra row folds up, so the header's bottom edge rises and more of the page shows.
    // The spring is allowed to overshoot a little, so the glass settles with a small bounce.
    const extraH = useSharedValue(0);
    // No glass inside this row, so fading it is fine
    const extraStyle = useAnimatedStyle(() => {
        const c = compact ? compact.value : 0;
        if (!extraH.value) return { marginTop: 10 };
        return {
            height: Math.max(0, extraH.value * (1 - c)),
            marginTop: interpolate(c, [0, 1], [10, 0], Extrapolation.EXTEND),
            opacity: interpolate(c, [0, 0.6], [1, 0], Extrapolation.CLAMP),
            overflow: "hidden",
        };
    });

    const subtitleStyle = useAnimatedStyle(() => ({
        opacity: slideFade.value,
        transform: [{ translateX: slideX.value }],
    }));

    // Pages without an extra row fold the subtitle instead (its line plus the gap above it: 18 + 2, larger
    // when the phone's text size is larger, so the line isn't cut off)
    const foldSubtitle = !!compact && !children;
    const { fontScale } = useWindowDimensions();
    const subtitleH = Math.ceil(18 * fontScale) + 2;
    const subtitleFoldStyle = useAnimatedStyle(() => {
        const c = foldSubtitle && compact ? compact.value : 0;
        return {
            height: Math.max(0, subtitleH * (1 - c)),
            opacity: interpolate(c, [0, 0.6], [1, 0], Extrapolation.CLAMP),
            overflow: "hidden",
        };
    });

    return (
        <GlassView
            colorScheme={isDark ? "dark" : "light"}
            onLayout={(e) => {
                const h = Math.ceil(e.nativeEvent.layout.height);
                // Only the full size sets the page's top space, so the page doesn't move while it shrinks
                if (h > 0 && !(compact && compact.value > 0.01)) onHeight?.(h);
            }}
            style={[styles.header, { paddingTop: safeTop + 6 }]}
        >
            <View style={styles.row} onLayout={backLabel ? (e) => setRowW(e.nativeEvent.layout.width) : undefined}>
                {backLabel ? (
                    <>
                        <Pressable
                            onLayout={(e) => setBackW(e.nativeEvent.layout.width)}
                            onPress={onBack}
                            hitSlop={8}
                            accessibilityRole="button"
                            accessibilityLabel={`Back to ${backLabel}`}
                        >
                            {/* A round arrow, the same size as the buttons on the right, so the title can sit in the middle */}
                            <GlassView isInteractive colorScheme={isDark ? "dark" : "light"} style={styles.btn}>
                                <Ionicons name="chevron-back" size={20} color={textPrimary} style={{ marginLeft: -2 }} />
                            </GlassView>
                        </Pressable>
                        <View style={{ flex: 1 }} />
                        {/* The title's full width, measured out of sight */}
                        <Text
                            aria-hidden
                            accessibilityElementsHidden
                            importantForAccessibility="no-hide-descendants"
                            onLayout={(e) => setTitleW(Math.ceil(e.nativeEvent.layout.width))}
                            style={[typography.title3, styles.measure, { fontWeight: "700" }]}
                        >
                            {title}
                        </Text>
                        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.backTitle, titlePad]}>
                            <Text
                                numberOfLines={1}
                                accessibilityRole="header"
                                style={[typography.title3, { color: textPrimary, fontWeight: "700", opacity: measured ? 1 : 0 }]}
                            >
                                {title}
                            </Text>
                        </View>
                    </>
                ) : (
                    <View style={{ flex: 1 }} accessibilityRole="header">
                        <Animated.Text numberOfLines={1} style={[styles.title, { color: textPrimary }]}>
                            {title}
                        </Animated.Text>
                        <Animated.View style={subtitleFoldStyle}>
                            <Animated.Text numberOfLines={1} style={[styles.subtitle, { color: textMuted }, subtitleStyle]}>
                                {subtitle}
                            </Animated.Text>
                        </Animated.View>
                    </View>
                )}

                {actions.map((a) => (
                    <Pressable
                        key={a.label}
                        onPress={a.onPress}
                        disabled={a.disabled}
                        hitSlop={6}
                        accessibilityRole="button"
                        accessibilityLabel={a.active ? `${a.label}, on` : a.label}
                        accessibilityState={{ disabled: !!a.disabled }}
                        style={({ pressed }) => [{ opacity: a.disabled ? 0.3 : pressed ? 0.7 : 1 }]}
                    >
                        <GlassView
                            isInteractive
                            tintColor={a.primary ? accentColor(isDark) : undefined}
                            colorScheme={isDark ? "dark" : "light"}
                            style={styles.btn}
                        >
                            <Ionicons name={a.icon} size={a.primary ? 20 : 18} color={a.primary ? "#fff" : a.active ? accentColor(isDark) : textPrimary} />
                        </GlassView>
                        {/* Beside the glass, not in it: it fades, and glass can't have anything fading inside */}
                        {a.active ? (
                            <Animated.View
                                entering={ZoomIn.duration(220)}
                                exiting={FadeOut.duration(160)}
                                pointerEvents="none"
                                style={[styles.dot, { backgroundColor: accentColor(isDark), borderColor: isDark ? "#1C1C1E" : "#FFFFFF" }]}
                            />
                        ) : null}
                    </Pressable>
                ))}
            </View>

            {children ? (
                <Animated.View style={extraStyle}>
                    <View
                        onLayout={(e) => {
                            const h = Math.ceil(e.nativeEvent.layout.height);
                            if (h > 0) extraH.value = h;
                        }}
                    >
                        {children}
                    </View>
                </Animated.View>
            ) : null}
        </GlassView>
    );
}

/** The row's gap, and a round button's size (styles.row, styles.btn) */
const GAP = 10;
const BTN = 36;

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
    row: { flexDirection: "row", alignItems: "center", gap: GAP },
    title: { fontSize: 28, fontWeight: "700", lineHeight: 34, letterSpacing: 0.2 },
    subtitle: { fontSize: 13, fontWeight: "400", lineHeight: 18, marginTop: 2 },
    backTitle: { alignItems: "center", justifyContent: "center" },
    measure: { position: "absolute", left: 0, top: 0, opacity: 0 },
    btn: { width: BTN, height: BTN, borderRadius: BTN / 2, alignItems: "center", justifyContent: "center", overflow: "hidden" },
    dot: { position: "absolute", top: -1, right: -1, width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
});
