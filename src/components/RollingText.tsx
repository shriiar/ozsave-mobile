// Text whose characters roll when it changes, like the iOS Timer's digits (the same motion as the house
// code on Profile): each changed character slides in while the old one slides out, in a small wave from
// left to right. Characters are matched from the right, so "$41.23" → "$66.23" rolls only the dollars,
// and a new leading digit drops in. `dir` 1 rolls up (new from below, for a bigger number), -1 rolls down.
import React, { useEffect, useRef, useState } from "react";
import { StyleProp, TextStyle, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSpring } from "react-native-reanimated";

const SPRING = { damping: 13, stiffness: 190, mass: 0.8 };

function RollingChar({
    ch,
    delay,
    height,
    dir,
    animateIn,
    style,
}: {
    ch: string;
    delay: number;
    height: number;
    dir: 1 | -1;
    animateIn: boolean;
    style: StyleProp<TextStyle>;
}) {
    const prev = useRef(ch);
    const [old, setOld] = useState<string | null>(null);
    const p = useSharedValue(animateIn ? 0 : 1); // 0 = old showing, 1 = new in place
    const d = useSharedValue<number>(dir);

    useEffect(() => {
        if (animateIn) p.value = withDelay(delay, withSpring(1, SPRING));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (prev.current === ch) return;
        setOld(prev.current);
        prev.current = ch;
        d.value = dir;
        p.value = 0;
        p.value = withDelay(delay, withSpring(1, SPRING));
    }, [ch, delay, dir, p, d]);

    const inStyle = useAnimatedStyle(() => ({
        transform: [{ translateY: (1 - p.value) * height * d.value }],
        opacity: Math.min(1, p.value * 1.6),
    }));
    const outStyle = useAnimatedStyle(() => ({
        transform: [{ translateY: -p.value * height * d.value }],
        opacity: Math.max(0, 1 - p.value * 1.6),
    }));

    return (
        <View style={{ overflow: "hidden", height }}>
            <Animated.Text style={[style, inStyle]}>{ch}</Animated.Text>
            {old !== null ? (
                <Animated.Text style={[style, { position: "absolute", left: 0, top: 0 }, outStyle]}>{old}</Animated.Text>
            ) : null}
        </View>
    );
}

export function RollingText({
    text,
    height,
    style,
    dir = 1,
    stagger = 35,
}: {
    text: string;
    /** The text's line height: how far a character travels */
    height: number;
    style: StyleProp<TextStyle>;
    dir?: 1 | -1;
    stagger?: number;
}) {
    // Characters that appear after the first render roll in too (a new leading digit)
    const mounted = useRef(false);
    useEffect(() => {
        mounted.current = true;
    }, []);
    const chars = Array.from(text);
    return (
        // One element for VoiceOver, read as the whole amount (not character by character)
        <View style={{ flexDirection: "row" }} accessible accessibilityRole="text" accessibilityLabel={text}>
            {chars.map((ch, i) => (
                <RollingChar
                    key={chars.length - i}
                    ch={ch}
                    delay={i * stagger}
                    height={height}
                    dir={dir}
                    animateIn={mounted.current}
                    style={style}
                />
            ))}
        </View>
    );
}

/** 1 when `value` went up since the last render, -1 when it went down (for RollingText's `dir`) */
export function useRollDirection(value: number): 1 | -1 {
    const last = useRef(value);
    const dir = useRef<1 | -1>(1);
    if (value !== last.current) {
        dir.current = value > last.current ? 1 : -1;
        last.current = value;
    }
    return dir.current;
}
