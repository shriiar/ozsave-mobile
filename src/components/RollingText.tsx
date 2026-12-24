// Text whose characters roll when it changes, like the iOS Timer's digits (the same motion as the house
// code on Profile): each changed character slides in while the old one slides out, in a small wave from
// left to right. Characters are matched from the right, so "$41.23" → "$66.23" rolls only the dollars,
// and a new leading digit drops in. `dir` 1 rolls up (new from below, for a bigger number), -1 rolls down.
import React, { useEffect, useRef } from "react";
import { StyleProp, TextStyle, View, useWindowDimensions } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSpring } from "react-native-reanimated";

const SPRING = { damping: 13, stiffness: 190, mass: 0.8 };

/**
 * One character. Each change mounts a fresh pair (the new character rolling in, the old one rolling out),
 * both already in their starting place in the same frame, so the character never blinks empty or pops
 * to its new value before rolling.
 */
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
    const gen = useRef<{ cur: string; old: string | null; n: number; dir: 1 | -1 }>({ cur: ch, old: null, n: 0, dir });
    if (gen.current.cur !== ch) gen.current = { cur: ch, old: gen.current.cur, n: gen.current.n + 1, dir };
    const g = gen.current;
    return (
        <View style={{ overflow: "hidden", height }}>
            <Slide key={`in${g.n}`} ch={g.cur} out={false} roll={g.n > 0 || animateIn} delay={delay} height={height} dir={g.dir} style={style} />
            {g.old !== null ? (
                <Slide key={`out${g.n}`} ch={g.old} out roll delay={delay} height={height} dir={g.dir} style={style} />
            ) : null}
        </View>
    );
}

function Slide({
    ch,
    out,
    roll,
    delay,
    height,
    dir,
    style,
}: {
    ch: string;
    out: boolean;
    roll: boolean;
    delay: number;
    height: number;
    dir: 1 | -1;
    style: StyleProp<TextStyle>;
}) {
    const p = useSharedValue(roll ? 0 : 1); // 0 = where it starts, 1 = done
    useEffect(() => {
        if (roll) p.value = withDelay(delay, withSpring(1, SPRING));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const anim = useAnimatedStyle(() =>
        out
            ? { transform: [{ translateY: -p.value * height * dir }], opacity: Math.max(0, 1 - p.value * 1.6) }
            : { transform: [{ translateY: (1 - p.value) * height * dir }], opacity: Math.min(1, p.value * 1.6) },
    );
    return (
        <Animated.Text style={[style, out ? { position: "absolute", left: 0, top: 0 } : null, anim]}>{ch}</Animated.Text>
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
    // The text grows with the phone's text size (Settings → Display & Brightness → Text Size), so its
    // window must grow with it, or larger sizes cut off the bottom of the digits
    const { fontScale } = useWindowDimensions();
    const h = Math.ceil(height * fontScale);
    return (
        // One element for VoiceOver, read as the whole amount (not character by character)
        <View style={{ flexDirection: "row" }} accessible accessibilityRole="text" accessibilityLabel={text}>
            {chars.map((ch, i) => (
                <RollingChar
                    key={chars.length - i}
                    ch={ch}
                    delay={i * stagger}
                    height={h}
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

/** An amount that rolls up when it grows and down when it shrinks (RollingText + useRollDirection) */
export function RollingNumber({
    value,
    text,
    height,
    style,
}: {
    /** The number, to tell which way to roll */
    value: number;
    /** How it's shown, e.g. "$166.00" */
    text: string;
    height: number;
    style: StyleProp<TextStyle>;
}) {
    const dir = useRollDirection(value);
    return <RollingText text={text} height={height} dir={dir} style={style} />;
}
