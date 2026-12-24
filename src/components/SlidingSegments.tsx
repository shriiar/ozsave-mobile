// src/components/SlidingSegments.tsx
// An iOS-style segmented picker whose highlight slides to the option you tap, with the same calm
// ease-in-out (about a third of a second) as the Dashboard's Week / Month and Spent / Income pickers.
// Each place keeps its own colours: only the motion is shared.
import React, { useEffect, useState } from "react";
import { tapSelection } from "@/src/lib/haptics";
import { Pressable, Text, View, type LayoutChangeEvent, type TextStyle, type ViewStyle } from "react-native";
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { EASE, MOVE_MS } from "../modules/dashboard/components/period/motion";

export function SlidingSegments<V extends string | number>({
    options,
    value,
    onChange,
    disabled,
    trackStyle,
    thumbStyle,
    itemStyle,
    labelStyle,
}: {
    options: { value: V; label: string }[];
    value: V;
    onChange: (v: V) => void;
    disabled?: boolean;
    /** The track: background, radius, padding */
    trackStyle: ViewStyle;
    /** The sliding highlight: background, radius, border, shadow */
    thumbStyle: ViewStyle;
    /** Each option's box: padding */
    itemStyle: ViewStyle;
    /** Each label, given whether it's the chosen one */
    labelStyle: (active: boolean) => TextStyle | TextStyle[];
}) {
    const index = Math.max(0, options.findIndex((o) => o.value === value));
    const [itemW, setItemW] = useState(0);
    const x = useSharedValue(0);
    const pad = (trackStyle.padding as number) ?? 0;

    // Slide to the chosen option; the first time (no width yet) it's simply placed there
    useEffect(() => {
        if (!itemW) return;
        x.value = withTiming(index * itemW, { duration: MOVE_MS, easing: EASE });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [index]);

    function onLayout(e: LayoutChangeEvent) {
        const w = (e.nativeEvent.layout.width - pad * 2) / options.length;
        if (Math.abs(w - itemW) < 0.5) return;
        setItemW(w);
        x.value = index * w;
    }

    const thumbAnim = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

    return (
        <View style={[{ flexDirection: "row" }, trackStyle]} onLayout={onLayout} accessibilityRole="tablist">
            {itemW ? (
                <Animated.View
                    pointerEvents="none"
                    style={[{ position: "absolute", top: pad, bottom: pad, left: pad, width: itemW }, thumbStyle, thumbAnim]}
                />
            ) : null}
            {options.map((o, i) => {
                const active = i === index;
                return (
                    <Pressable
                        key={String(o.value)}
                        disabled={disabled}
                        onPress={() => {
                            if (o.value !== value) tapSelection();
                            onChange(o.value);
                        }}
                        style={[{ flex: 1, alignItems: "center", justifyContent: "center" }, itemStyle]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                    >
                        <Text style={labelStyle(active)}>{o.label}</Text>
                    </Pressable>
                );
            })}
        </View>
    );
}

/** A line of text that cross-fades when its words change (the help line under a picker) */
export function FadeSwapText({ text, style }: { text: string; style: TextStyle | TextStyle[] }) {
    return (
        <Animated.Text key={text} entering={FADE_IN} style={style}>
            {text}
        </Animated.Text>
    );
}

const FADE_IN = FadeIn.duration(MOVE_MS).easing(EASE);
