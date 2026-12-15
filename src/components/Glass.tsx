// src/components/Glass.tsx
// Liquid glass where the phone has it (iOS 26+). Elsewhere expo-glass-effect draws a plain see-through
// View: tinted buttons (orange Save, the + in headers) lose their colour and their white label vanishes,
// and bars/buttons have no surface at all. So on older phones:
// - tinted glass  -> a solid button in its tint colour (frosted orange would wash out the white text);
// - plain glass   -> iOS 18 and older: the system frosted blur (what iOS used before liquid glass);
//                    Android: a soft see-through card colour (blur there is slow and patchy).
import React from "react";
import { Platform, StyleSheet, View, type ViewProps } from "react-native";
import { BlurView } from "expo-blur";
import { GlassView as ExpoGlassView, isLiquidGlassAvailable, type GlassViewProps } from "expo-glass-effect";

const HAS_GLASS = (() => {
  try {
    return isLiquidGlassAvailable();
  } catch {
    return false;
  }
})();

export function GlassView(props: GlassViewProps) {
  if (HAS_GLASS) return <ExpoGlassView {...props} />;

  const { tintColor, style, glassEffectStyle, isInteractive, colorScheme, ...rest } = props;
  const dark = colorScheme === "dark";

  if (tintColor) {
    return <View {...rest} style={[style, { backgroundColor: tintColor }]} />;
  }

  if (Platform.OS === "ios") {
    return (
      <BlurView
        {...(rest as ViewProps)}
        intensity={100}
        tint={dark ? "systemChromeMaterialDark" : "systemChromeMaterialLight"}
        style={[styles.clip, style]}
      />
    );
  }

  return (
    <View
      {...rest}
      style={[style, { backgroundColor: dark ? "rgba(44,44,46,0.94)" : "rgba(255,255,255,0.94)" }]}
    />
  );
}

const styles = StyleSheet.create({
  // Blur doesn't follow borderRadius unless the view clips.
  clip: { overflow: "hidden" },
});
