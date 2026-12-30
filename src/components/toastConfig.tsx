// src/components/toastConfig.tsx
// The app's toasts drawn as an iOS-style banner: a frosted capsule with an SF Symbol, a bold line
// and an optional second line. Swipe it up or tap it to close (a toast's own onPress runs instead).
// props.action (e.g. "Try again") shows on the right: tapping the banner does it (the toast's onPress).
//
// Frosted material, not GlassView: react-native-toast-message fades its container's opacity, and an
// opacity-animated ancestor breaks the native glass rendering on iOS 26+.
import React, { useRef } from "react";
import { Animated, PanResponder, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Toast, { type ToastConfigParams } from "react-native-toast-message";
import { BlurView } from "expo-blur";
import { SymbolView, type SFSymbol } from "expo-symbols";
import { Ionicons } from "@/src/components/Icon";
import { typography } from "../theme/typography";

type Kind = "success" | "error" | "info";

const KINDS: Record<Kind, { symbol: SFSymbol; ionicon: keyof typeof Ionicons.glyphMap; color: string; label: string }> = {
  success: { symbol: "checkmark.circle.fill", ionicon: "checkmark-circle", color: "#34C759", label: "Done" },
  error: { symbol: "exclamationmark.circle.fill", ionicon: "alert-circle", color: "#FF3B30", label: "Problem" },
  info: { symbol: "info.circle.fill", ionicon: "information-circle", color: "#FF9500", label: "Note" },
};

function Banner({ kind, isDark, text1, text2, onPress, props }: { kind: Kind; isDark: boolean } & ToastConfigParams<any>) {
  const k = KINDS[kind];
  const action: string | undefined = props?.action;
  const translateY = useRef(new Animated.Value(0)).current;

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6,
      onPanResponderMove: (_, g) => {
        // Follows the finger up; resists going down, like a system banner
        translateY.setValue(g.dy < 0 ? g.dy : g.dy / 6);
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy < -24 || g.vy < -0.5) {
          Animated.timing(translateY, { toValue: -140, duration: 160, useNativeDriver: true }).start(() => {
            Toast.hide();
            translateY.setValue(0);
          });
        } else {
          Animated.spring(translateY, { toValue: 0, useNativeDriver: true, damping: 18, stiffness: 260 }).start();
        }
      },
    })
  ).current;

  const titleColor = isDark ? "#FFFFFF" : "#000000";
  const bodyColor = isDark ? "rgba(235,235,245,0.7)" : "rgba(60,60,67,0.75)";

  return (
    <View style={styles.wrapper} pointerEvents="box-none">
      <Animated.View {...pan.panHandlers} style={[styles.shadow, { transform: [{ translateY }] }]}>
        <Pressable
          onPress={() => (onPress ? onPress() : Toast.hide())}
          accessibilityRole="alert"
          accessibilityLabel={[k.label, text1, text2].filter(Boolean).join(". ")}
          accessibilityHint={action ? `Tap to ${action.toLowerCase()}, or swipe up to close` : "Swipe up or tap to close"}
        >
          <BlurView
            intensity={Platform.OS === "ios" ? 80 : 100}
            tint={isDark ? "systemChromeMaterialDark" : "systemChromeMaterialLight"}
            style={[
              styles.capsule,
              text2 ? styles.twoLine : null,
              {
                // Android has no system material: back the blur with a solid tone
                backgroundColor:
                  Platform.OS === "ios" ? "transparent" : isDark ? "rgba(44,44,46,0.97)" : "rgba(255,255,255,0.97)",
                borderColor: isDark ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.05)",
              },
            ]}
          >
            <SymbolView
              name={k.symbol}
              tintColor={k.color}
              size={24}
              weight="semibold"
              style={styles.icon}
              fallback={<Ionicons name={k.ionicon} size={24} color={k.color} style={styles.icon} />}
            />
            <View style={styles.texts}>
              <Text style={[typography.subheadlineEmphasized, styles.title, { color: titleColor }]} numberOfLines={2}>
                {text1}
              </Text>
              {text2 ? (
                <Text style={[styles.body, { color: bodyColor }]} numberOfLines={2}>
                  {text2}
                </Text>
              ) : null}
            </View>
            {action ? (
              <Text style={[typography.subheadlineEmphasized, styles.action, { color: isDark ? "#FF9F0A" : "#FF9500" }]}>{action}</Text>
            ) : null}
          </BlurView>
        </Pressable>
      </Animated.View>
    </View>
  );
}

export const createToastConfig = (resolvedTheme: "light" | "dark") => {
  const isDark = resolvedTheme === "dark";
  return {
    success: (p: ToastConfigParams<any>) => <Banner kind="success" isDark={isDark} {...p} />,
    error: (p: ToastConfigParams<any>) => <Banner kind="error" isDark={isDark} {...p} />,
    info: (p: ToastConfigParams<any>) => <Banner kind="info" isDark={isDark} {...p} />,
  };
};

const styles = StyleSheet.create({
  wrapper: {
    width: "100%",
    alignItems: "center",
    paddingHorizontal: 16,
  },
  shadow: {
    maxWidth: 440,
    borderRadius: 999,
    shadowColor: "#000",
    shadowOpacity: 0.14,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  capsule: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 50,
    paddingLeft: 14,
    paddingRight: 20,
    paddingVertical: 12,
    borderRadius: 999,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
  },
  // Two lines don't fit a pill's round ends: a rounded card like an iOS notification instead
  twoLine: {
    borderRadius: 24,
    paddingVertical: 12,
  },
  icon: {
    width: 24,
    height: 24,
  },
  texts: {
    flexShrink: 1,
  },
  title: {
    letterSpacing: -0.2,
  },
  action: {
    marginLeft: 4,
    letterSpacing: -0.2,
  },
  body: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 1,
    letterSpacing: -0.1,
  },
});
