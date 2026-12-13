// src/components/AppLogo.tsx
// The app icon (the orange "Shared O" tile) for use inside the app, so screens always show the
// same logo as the home screen. Same art as assets/images/icon.png, with iOS's icon corner shape.
import React from "react";
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

const ICON = require("../../assets/images/icon.png");

export function AppLogo({ size = 64, style }: { size?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View
      style={[styles.clip, { width: size, height: size, borderRadius: size * 0.225 }, style]}
      accessible
      accessibilityRole="image"
      accessibilityLabel="OzSave"
    >
      <Image source={ICON} style={{ width: size, height: size }} />
    </View>
  );
}

const styles = StyleSheet.create({
  clip: {
    overflow: "hidden",
    borderCurve: "continuous",
  },
});
