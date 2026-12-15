// Pull to refresh for the lists under a floating header (Costs, Bills, Income).
//
// On iOS these lists can come to rest a status bar's height (62pt) below their top: when a tab first
// opens, and after a pull to refresh. The list's own inset is 0, so it's iOS leaving it short, and
// nothing pushes it back. That shows as a gap between the header and the page. So whenever the list
// settles above its top (you're not touching it and it isn't refreshing), slide it back.
import { useCallback, useEffect, useRef, useState } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";

type Scrollable = { scrollToOffset: (p: { offset: number; animated?: boolean }) => void } | null;

export function usePullRefresh(listRef: { current: Scrollable }, refresh: () => Promise<unknown>) {
    const [pulling, setPulling] = useState(false);
    const busy = useRef(false); // refreshing, read without waiting for a render
    const touched = useRef(false); // you've dragged the list since it opened
    const dragging = useRef(false);
    const y = useRef(0);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const refreshRef = useRef(refresh);
    refreshRef.current = refresh;

    const settle = useCallback(() => {
        if (!dragging.current && !busy.current && y.current < -0.5) {
            listRef.current?.scrollToOffset({ offset: 0, animated: true });
        }
    }, [listRef]);

    // Check once the bounce has had time to finish
    const settleSoon = useCallback(
        (ms: number) => {
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(settle, ms);
        },
        [settle]
    );
    useEffect(
        () => () => {
            if (timer.current) clearTimeout(timer.current);
        },
        []
    );

    const onRefresh = useCallback(async () => {
        busy.current = true;
        setPulling(true);
        try {
            await refreshRef.current();
        } finally {
            busy.current = false;
            setPulling(false);
            settleSoon(500);
        }
    }, [settleSoon]);

    const onScroll = useCallback(
        (e: NativeSyntheticEvent<NativeScrollEvent>) => {
            y.current = e.nativeEvent.contentOffset.y;
            // First open: iOS moves the list down before you've touched it. Put it straight back.
            if (!touched.current && y.current < -0.5) listRef.current?.scrollToOffset({ offset: 0, animated: false });
        },
        [listRef]
    );
    const onDragStart = useCallback(() => {
        touched.current = true;
        dragging.current = true;
        if (timer.current) clearTimeout(timer.current);
    }, []);
    const onDragEnd = useCallback(() => {
        dragging.current = false;
        settleSoon(600);
    }, [settleSoon]);
    const onRest = useCallback(() => settleSoon(50), [settleSoon]);

    return { pulling, onRefresh, onScroll, onDragStart, onDragEnd, onRest };
}
