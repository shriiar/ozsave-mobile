import React, { useEffect, useMemo, useRef, useState } from "react";
import { tapSelection } from "@/src/lib/haptics";
import { View, Text, StyleSheet, Animated, PanResponder } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import { LargeTitleHeader } from "../../../../components/LargeTitleHeader";
import { useTheme } from "../../../../context/ThemeContext";
import { typography } from "../../../../theme/typography";

export type RangeKey = "7d" | "14d" | "30d";

// 7d / 14d / 30d are really a calendar week, two weeks and a month, so say that.
const RANGE_TABS: { key: RangeKey; label: string }[] = [
  { key: "7d", label: "Week" },
  { key: "14d", label: "2 weeks" },
  { key: "30d", label: "Month" },
];

const SEGMENT_PADDING = 3;

export function DashboardHeader(props: {
  range: RangeKey;
  onRangeChange: (r: RangeKey) => void;
  /** The period in plain words, e.g. "7 – 13 Dec" or "December 2026". */
  dateLabel: string;
  /** Where that is from today, e.g. "This week", "Last month", "3 weeks ago". */
  relativeLabel: string;
  /** First day of the shown period (yyyy-mm-dd); the label slides in from the side you moved to. */
  periodStart?: string;
  canGoForward: boolean;
  onPrev: () => void;
  onNext: () => void;
  /** The header's full height, for the page's top padding */
  onHeight?: (h: number) => void;
  /** 0 = full size, 1 = smaller while you scroll down (the Week / 2 weeks / Month row folds away) */
  compact?: SharedValue<number>;
}) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  const textPrimary = isDark ? "#FFFFFF" : "#000000";
  const hairline = isDark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.08)";
  // iOS segmented control: a raised neutral thumb, no brand colour (orange is kept for actions)
  const thumbColor = isDark ? "#636366" : "#FFFFFF";
  // Solid, so the header's glass doesn't show through the range control
  const trackColor = isDark ? "#2C2C2E" : "#EEEEF0";

  // --- Slide-to-select segmented control -----------------------------------
  // A single PanResponder drives both taps and drags across the whole strip,
  // like Apple's native UISegmentedControl: touching down anywhere selects
  // that segment immediately, and dragging updates the selection live as
  // your finger crosses into the next segment. The highlight thumb only
  // animates `transform`, never `opacity` — an opacity-animated ancestor of
  // a GlassView permanently breaks its native glass rendering on iOS 26.1+.
  const [trackWidth, setTrackWidth] = useState(0);
  const trackWidthRef = useRef(0);
  const segmentWidth = trackWidth / RANGE_TABS.length;

  const activeIndex = Math.max(0, RANGE_TABS.findIndex((t) => t.key === props.range));
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;

  const onRangeChangeRef = useRef(props.onRangeChange);
  onRangeChangeRef.current = props.onRangeChange;

  const thumbX = useRef(new Animated.Value(0)).current;
  const isDraggingRef = useRef(false);
  const lastIndexRef = useRef(activeIndex);
  const [segmentPressed, setSegmentPressed] = useState(false);

  function indexFromX(x: number) {
    const w = trackWidthRef.current;
    if (!w) return activeIndexRef.current;
    const segW = w / RANGE_TABS.length;
    return Math.min(RANGE_TABS.length - 1, Math.max(0, Math.floor(x / segW)));
  }

  function snapTo(index: number, animated: boolean) {
    const segW = trackWidthRef.current / RANGE_TABS.length;
    const target = index * segW;
    if (animated) {
      Animated.spring(thumbX, { toValue: target, useNativeDriver: true, damping: 18, mass: 0.7, stiffness: 220 }).start();
    } else {
      thumbX.setValue(target);
    }
  }

  function commit() {
    isDraggingRef.current = false;
    setSegmentPressed(false);
    snapTo(lastIndexRef.current, true);
    // Only fire the actual range change (which triggers a data refetch) once
    // the gesture ends — not on every segment the finger passes through
    // while dragging, to avoid firing a request per crossed segment.
    if (lastIndexRef.current !== activeIndexRef.current) {
      onRangeChangeRef.current(RANGE_TABS[lastIndexRef.current].key);
    }
  }

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => trackWidthRef.current > 0,
      onMoveShouldSetPanResponder: () => trackWidthRef.current > 0,
      onPanResponderGrant: (evt) => {
        isDraggingRef.current = true;
        setSegmentPressed(true);
        const x = evt.nativeEvent.locationX - SEGMENT_PADDING;
        const segW = trackWidthRef.current / RANGE_TABS.length;
        thumbX.setValue(Math.min(trackWidthRef.current - segW, Math.max(0, x - segW / 2)));
        lastIndexRef.current = indexFromX(x);
        if (lastIndexRef.current !== activeIndexRef.current) tapSelection();
      },
      onPanResponderMove: (evt) => {
        const x = evt.nativeEvent.locationX - SEGMENT_PADDING;
        const segW = trackWidthRef.current / RANGE_TABS.length;
        thumbX.setValue(Math.min(trackWidthRef.current - segW, Math.max(0, x - segW / 2)));
        // A tick each time the finger crosses into another option, like Apple's own switch
        const i = indexFromX(x);
        if (i !== lastIndexRef.current) tapSelection();
        lastIndexRef.current = i;
      },
      onPanResponderRelease: commit,
      onPanResponderTerminate: commit,
    })
  ).current;

  // Keep the thumb in sync when the range changes from outside a drag
  // (initial mount, or programmatic changes elsewhere).
  useEffect(() => {
    if (isDraggingRef.current) return;
    lastIndexRef.current = activeIndex;
    snapTo(activeIndex, trackWidth > 0);
  }, [activeIndex, trackWidth]);

  // The dates slide in from the side you moved to (older = from the left)
  const lastStartRef = useRef(props.periodStart);
  const fromRef = useRef(0);
  if (lastStartRef.current !== props.periodStart) {
    fromRef.current = props.periodStart && lastStartRef.current && props.periodStart < lastStartRef.current ? -1 : 1;
    lastStartRef.current = props.periodStart;
  }

  const thumbWidth = useMemo(() => (trackWidth > 0 ? trackWidth / RANGE_TABS.length : 0), [trackWidth]);

  return (
    <LargeTitleHeader
      title="Dashboard"
      subtitle={`${props.dateLabel} · ${props.relativeLabel}`}
      subtitleKey={props.periodStart}
      subtitleFrom={fromRef.current}
      isDark={isDark}
      onHeight={props.onHeight}
      compact={props.compact}
      actions={[
        { icon: "chevron-back", label: "Previous period", onPress: props.onPrev },
        { icon: "chevron-forward", label: "Next period", onPress: props.onNext, disabled: !props.canGoForward },
      ]}
    >
      {/* Range: Week / 2 weeks / Month. Tap or drag across, like the native segmented control. */}
      <View
        style={[styles.segmentedWrap, { opacity: segmentPressed ? 0.85 : 1 }]}
        onLayout={(e) => {
          const w = Math.max(0, e.nativeEvent.layout.width - SEGMENT_PADDING * 2);
          trackWidthRef.current = w;
          setTrackWidth(w);
        }}
        {...panResponder.panHandlers}
      >
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFillObject,
            { borderRadius: 10, backgroundColor: trackColor },
          ]}
        />

        {thumbWidth > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.segmentThumb,
              {
                position: "absolute",
                left: SEGMENT_PADDING,
                top: SEGMENT_PADDING,
                bottom: SEGMENT_PADDING,
                width: thumbWidth,
                backgroundColor: thumbColor,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: hairline,
                transform: [{ translateX: thumbX }],
              },
            ]}
          />
        )}

        <View style={styles.segmentLabelsRow} pointerEvents="none">
          {RANGE_TABS.map((opt) => {
            const active = opt.key === props.range;
            return (
              <View
                key={opt.key}
                style={styles.segmentTouch}
                accessible
                accessibilityRole="button"
                accessibilityLabel={opt.label}
                accessibilityState={{ selected: active }}
              >
                <Text
                  style={[
                    active ? typography.footnoteEmphasized : typography.footnote,
                    { color: textPrimary },
                  ]}
                >
                  {opt.label}
                </Text>
              </View>
            );
          })}
        </View>
      </View>

    </LargeTitleHeader>
  );
}

const styles = StyleSheet.create({
  segmentedWrap: {
    flexDirection: "row",
    height: 32,
    borderRadius: 10,
    overflow: "hidden",
  },
  segmentLabelsRow: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: "row",
    padding: SEGMENT_PADDING,
  },
  segmentTouch: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentThumb: {
    borderRadius: 7,
  },
});
