// src/components/RemovableRow.tsx
// A list row that folds away when it's deleted, like iOS: it fades and collapses to nothing, and the rows
// below slide up into its place. The list only drops the item once the row has no height left, so
// nothing jumps.
import React, { useEffect } from "react";
import { type LayoutChangeEvent } from "react-native";
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

const DURATION = 280;

export function RemovableRow({
    removing,
    onRemoved,
    children,
}: {
    /** Start folding away (the server has confirmed the delete) */
    removing: boolean;
    /** Called once the row has fully collapsed: drop the item from the list now */
    onRemoved: () => void;
    children: React.ReactNode;
}) {
    const height = useSharedValue(0); // the row's natural height, measured before it folds
    const progress = useSharedValue(1); // 1 = fully shown, 0 = gone
    const folding = useSharedValue(false);

    useEffect(() => {
        if (!removing) return;
        folding.value = true;
        progress.value = withTiming(0, { duration: DURATION, easing: Easing.inOut(Easing.cubic) }, (finished) => {
            if (finished) scheduleOnRN(onRemoved);
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [removing]);

    function onLayout(e: LayoutChangeEvent) {
        if (!removing) height.value = e.nativeEvent.layout.height;
    }

    const style = useAnimatedStyle(() => {
        if (!folding.value) return {};
        return {
            height: height.value * progress.value,
            // the content fades out a little ahead of the collapse, so it never looks squashed
            opacity: interpolate(progress.value, [0.35, 1], [0, 1], "clamp"),
            overflow: "hidden",
        };
    });

    return (
        <Animated.View onLayout={onLayout} style={style}>
            {children}
        </Animated.View>
    );
}
