// src/components/RemovableRow.tsx
// A list row that comes and goes smoothly, like iOS:
//   - removed: it fades and folds to nothing, and the rows below slide up into its place. The list only
//     drops the item once the row has no height left, so nothing jumps.
//   - added (`appearing`): it opens up its space, pushing the rows below down, and fades in.
//   - busy (`locked`, while the server deletes it): can't be tapped or swiped.
//   - put back (`removing` turns off again, e.g. the delete failed): it opens back up.
import React, { useEffect, useState } from "react";
import { type LayoutChangeEvent } from "react-native";
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

const DURATION = 280;
const EASE = Easing.inOut(Easing.cubic);
/** About how long a sheet takes to slide away: new list rows wait for it, so the add is seen happening */
export const APPEAR_AFTER_SHEET = 380;

export function RemovableRow({
    removing,
    onRemoved,
    appearing = false,
    appearDelay = 0,
    locked = false,
    children,
}: {
    /** Start folding away */
    removing: boolean;
    /** Called once the row has fully collapsed: drop the item from the list now */
    onRemoved?: () => void;
    /** It's new: open up from nothing when it first shows (read on mount only) */
    appearing?: boolean;
    /** Wait this long before opening, e.g. for the add sheet to slide away so you see it happen */
    appearDelay?: number;
    /** Busy (being deleted): dimmed, and taps and swipes don't reach it */
    locked?: boolean;
    children: React.ReactNode;
}) {
    const [startHidden] = useState(appearing);
    const height = useSharedValue(0); // the row's natural height
    const progress = useSharedValue(startHidden ? 0 : 1); // 1 = fully shown, 0 = gone
    const animating = useSharedValue(startHidden); // only take over the height while moving
    // Opening: the content floats (absolute) so it keeps its own height while the space around it grows
    const [phase, setPhase] = useState<"measure" | "opening" | "done">(startHidden ? "measure" : "done");

    // Hand the height back to normal layout only after the content has stopped floating
    useEffect(() => {
        if (phase === "done" && startHidden && !removing) animating.value = false;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [phase]);

    const wasRemoving = React.useRef(false);
    useEffect(() => {
        if (!removing) {
            // Put back (the delete failed): open up again, then hand the height back to normal layout
            if (wasRemoving.current) {
                wasRemoving.current = false;
                progress.value = withTiming(1, { duration: DURATION, easing: EASE }, (finished) => {
                    if (finished) animating.value = false;
                });
            }
            return;
        }
        wasRemoving.current = true;
        animating.value = true;
        progress.value = withTiming(0, { duration: DURATION, easing: EASE }, (finished) => {
            if (finished && onRemoved) scheduleOnRN(onRemoved);
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [removing]);

    const dim = useSharedValue(locked ? 1 : 0);
    useEffect(() => {
        dim.value = withTiming(locked ? 1 : 0, { duration: 160 });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [locked]);
    const dimStyle = useAnimatedStyle(() => ({ opacity: 1 - 0.55 * dim.value }));

    // Measured on the inside, so it's the natural height even while the outside is squeezed
    function onLayout(e: LayoutChangeEvent) {
        const h = e.nativeEvent.layout.height;
        if (removing || h <= 0) return;
        height.value = h;
        if (phase === "measure") {
            setPhase("opening");
            progress.value = withDelay(
                appearDelay,
                withTiming(1, { duration: DURATION, easing: EASE }, (finished) => {
                    if (finished) scheduleOnRN(setPhase, "done");
                })
            );
        }
    }

    const style = useAnimatedStyle(() => {
        // Reset explicitly when still: a style key that's simply left out keeps its last animated value on
        // the native view, which would pin the row at its old height (cutting it off when it later grows,
        // e.g. when it takes over a deleted row's day heading).
        if (!animating.value) return { height: "auto", opacity: 1, overflow: "visible" };
        return {
            height: height.value * progress.value,
            // the content fades a little behind the space, so it never looks squashed
            opacity: interpolate(progress.value, [0.35, 1], [0, 1], "clamp"),
            overflow: "hidden",
        };
    });

    return (
        <Animated.View style={style} pointerEvents={locked ? "none" : "auto"} accessibilityState={{ disabled: locked, busy: locked }}>
            <Animated.View onLayout={onLayout} style={[phase === "done" ? undefined : { position: "absolute", left: 0, right: 0, top: 0 }, dimStyle]}>
                {children}
            </Animated.View>
        </Animated.View>
    );
}

/**
 * Which rows are new since the list last showed, so they can open up (`appearing`).
 * Nothing animates while loading, the first time the list shows, or after `resetKey` changes (new
 * filters). While more pages can still load, rows added after everything already seen are the next
 * page arriving as you scroll, so they just appear.
 */
export function useAppearingIds(ids: string[], opts: { ready: boolean; resetKey?: string; moreToLoad?: boolean }) {
    const { ready, resetKey = "", moreToLoad = false } = opts;
    const known = React.useRef<Set<string> | null>(null);
    const lastKey = React.useRef(resetKey);
    if (lastKey.current !== resetKey) {
        lastKey.current = resetKey;
        known.current = null;
    }

    const appearing = new Set<string>();
    if (known.current) {
        let lastKnown = -1;
        ids.forEach((id, i) => {
            if (known.current!.has(id)) lastKnown = i;
        });
        ids.forEach((id, i) => {
            if (!known.current!.has(id) && (!moreToLoad || i < lastKnown)) appearing.add(id);
        });
    }

    useEffect(() => {
        if (!ready) return;
        const set = known.current ?? new Set<string>();
        ids.forEach((id) => set.add(id));
        known.current = set;
    });

    return appearing;
}
