import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, Pressable, StyleSheet, LayoutChangeEvent, Animated, PanResponder } from "react-native";
import { GlassView } from "expo-glass-effect";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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
  onLayout?: (e: LayoutChangeEvent) => void;
}) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const insets = useSafeAreaInsets();

  const textPrimary = isDark ? "rgba(255,255,255,0.92)" : "#0F172A";
  const textMuted = isDark ? "rgba(235,235,245,0.6)" : "rgba(60,60,67,0.6)";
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
      },
      onPanResponderMove: (evt) => {
        const x = evt.nativeEvent.locationX - SEGMENT_PADDING;
        const segW = trackWidthRef.current / RANGE_TABS.length;
        thumbX.setValue(Math.min(trackWidthRef.current - segW, Math.max(0, x - segW / 2)));
        lastIndexRef.current = indexFromX(x);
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

  // Period label: slide out and back in from the direction of travel (older = from the left)
  const labelX = useRef(new Animated.Value(0)).current;
  const labelFade = useRef(new Animated.Value(1)).current;
  const lastStartRef = useRef(props.periodStart);
  useEffect(() => {
    const prev = lastStartRef.current;
    lastStartRef.current = props.periodStart;
    if (!prev || !props.periodStart || prev === props.periodStart) return;
    const from = props.periodStart < prev ? -24 : 24;
    labelX.setValue(from);
    labelFade.setValue(0);
    Animated.parallel([
      Animated.spring(labelX, { toValue: 0, useNativeDriver: true, damping: 20, mass: 0.6, stiffness: 260 }),
      Animated.timing(labelFade, { toValue: 1, duration: 160, useNativeDriver: true }),
    ]).start();
  }, [props.periodStart, labelX, labelFade]);

  const thumbWidth = useMemo(() => (trackWidth > 0 ? trackWidth / RANGE_TABS.length : 0), [trackWidth]);

  return (
    <GlassView
      colorScheme={isDark ? "dark" : "light"}
      onLayout={props.onLayout}
      style={[styles.header, { paddingTop: insets.top + 8 }]}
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

      {/* Period stepper: ‹  7 – 13 Dec / This week  › */}
      <View style={styles.stepperRow}>
        <Pressable
          onPress={props.onPrev}
          hitSlop={8}
          style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }]}
          accessibilityRole="button"
          accessibilityLabel="Previous period"
        >
          <GlassView isInteractive colorScheme={isDark ? "dark" : "light"} style={styles.stepperBtn}>
            <Ionicons name="chevron-back" size={18} color={textPrimary} />
          </GlassView>
        </Pressable>

        {/* Only Text inside: opacity here never touches a GlassView */}
        <Animated.View
          style={[styles.periodText, { opacity: labelFade, transform: [{ translateX: labelX }] }]}
          accessible
          accessibilityLabel={`${props.dateLabel}, ${props.relativeLabel}`}
        >
          <Text style={[typography.headline, { color: textPrimary }]} numberOfLines={1}>
            {props.dateLabel}
          </Text>
          <Text style={[typography.footnote, { color: textMuted, marginTop: 1 }]} numberOfLines={1}>
            {props.relativeLabel}
          </Text>
        </Animated.View>

        <Pressable
          onPress={props.onNext}
          disabled={!props.canGoForward}
          hitSlop={8}
          style={({ pressed }) => [{ opacity: !props.canGoForward ? 0.3 : pressed ? 0.6 : 1 }]}
          accessibilityRole="button"
          accessibilityLabel="Next period"
          accessibilityState={{ disabled: !props.canGoForward }}
        >
          <GlassView isInteractive colorScheme={isDark ? "dark" : "light"} style={styles.stepperBtn}>
            <Ionicons name="chevron-forward" size={18} color={textPrimary} />
          </GlassView>
        </Pressable>
      </View>
    </GlassView>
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
  stepperRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 12,
  },
  periodText: {
    flex: 1,
    alignItems: "center",
  },
  stepperBtn: {
    height: 36,
    width: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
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
