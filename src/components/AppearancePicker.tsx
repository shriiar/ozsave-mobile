// src/components/AppearancePicker.tsx
// Profile's Appearance card, laid out like iOS Settings > Display & Brightness: a Light and a Dark
// phone preview with a round check under the one in use, and an Automatic switch that follows the
// iPhone. Picking Light or Dark turns Automatic off, as it does in iOS.
import React, { useEffect, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { Ionicons } from "@/src/components/Icon";
import { useTheme } from "../context/ThemeContext";
import { useTokens, type Tokens } from "../modules/cost/AddCostModal";
import { accentColor } from "../theme/accent";
import { typography } from "../theme/typography";

type Look = "light" | "dark";

// Long enough for the switch's thumb to finish sliding, so the crossfade never catches it mid-way
const SWITCH_SETTLE_MS = 260;

/** A tiny phone showing the app in that look: header, two cards, an orange button, the tab bar. */
function PhonePreview({ look }: { look: Look }) {
  const dark = look === "dark";
  const page = dark ? "#000000" : "#F2F2F7";
  const card = dark ? "#1C1C1E" : "#FFFFFF";
  const line = dark ? "rgba(255,255,255,0.22)" : "rgba(0,0,0,0.12)";
  const lineSoft = dark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.07)";
  return (
    <View style={[styles.phone, { backgroundColor: page, borderColor: dark ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.10)" }]}>
      <View style={[styles.island, { backgroundColor: dark ? "#1C1C1E" : "#000" }]} />
      <View style={[styles.bar, { width: 30, backgroundColor: line, marginTop: 14 }]} />
      <View style={[styles.miniCard, { backgroundColor: card }]}>
        <View style={[styles.bar, { width: 22, backgroundColor: lineSoft }]} />
        <View style={[styles.bar, { width: 34, height: 6, backgroundColor: line, marginTop: 4 }]} />
      </View>
      <View style={[styles.miniCard, { backgroundColor: card, paddingVertical: 6 }]}>
        <View style={[styles.bar, { width: 40, backgroundColor: lineSoft }]} />
        <View style={[styles.bar, { width: 28, backgroundColor: lineSoft, marginTop: 4 }]} />
      </View>
      <View style={[styles.miniButton, { backgroundColor: accentColor(dark) }]} />
      <View style={[styles.miniTabs, { backgroundColor: card }]}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.tabDot, { backgroundColor: i === 0 ? accentColor(dark) : line }]} />
        ))}
      </View>
    </View>
  );
}

function Check({ on, T }: { on: boolean; T: Tokens }) {
  return on ? (
    <View style={[styles.check, { backgroundColor: T.accent, borderColor: T.accent }]}>
      <Ionicons name="checkmark" size={14} color="#FFFFFF" />
    </View>
  ) : (
    <View style={[styles.check, { borderColor: T.separator }]} />
  );
}

export function AppearancePicker() {
  const { theme, resolvedTheme, setTheme, mounted } = useTheme();
  const T = useTokens(resolvedTheme === "dark");

  // The switch moves at once; the theme follows when its thumb has settled
  const [automatic, setAutomatic] = useState(theme === "system");
  useEffect(() => setAutomatic(theme === "system"), [theme]);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (pending.current) clearTimeout(pending.current);
  }, []);

  if (!mounted) return null;

  function pick(look: Look) {
    if (pending.current) clearTimeout(pending.current);
    setAutomatic(false);
    if (theme !== look) setTheme(look);
  }

  function onAutomatic(on: boolean) {
    setAutomatic(on);
    if (pending.current) clearTimeout(pending.current);
    // Off: stay on what's showing now, as iOS does
    pending.current = setTimeout(() => setTheme(on ? "system" : resolvedTheme), SWITCH_SETTLE_MS);
  }

  return (
    <View>
      <View style={[styles.card, { backgroundColor: T.card }]}>
        <View style={styles.options}>
          {(["light", "dark"] as Look[]).map((look) => {
            const selected = resolvedTheme === look;
            const label = look === "light" ? "Light" : "Dark";
            return (
              <Pressable
                key={look}
                onPress={() => pick(look)}
                style={({ pressed }) => [styles.option, { opacity: pressed ? 0.7 : 1 }]}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={`${label} appearance`}
              >
                <PhonePreview look={look} />
                <Text style={[typography.subheadline, { color: T.text, marginTop: 10 }]}>{label}</Text>
                <View style={{ marginTop: 8 }}>
                  <Check on={selected} T={T} />
                </View>
              </Pressable>
            );
          })}
        </View>

        <View style={[styles.sep, { backgroundColor: T.separator }]} />

        <View style={styles.row}>
          <Text style={[typography.body, { color: T.text, flex: 1 }]}>Automatic</Text>
          <Switch
            value={automatic}
            onValueChange={onAutomatic}
            trackColor={Platform.OS === "ios" ? undefined : { false: "#767577", true: "#34C759" }}
            accessibilityLabel="Automatic appearance"
          />
        </View>
      </View>
      <Text style={[typography.footnote, { color: T.muted, paddingHorizontal: 16, marginTop: 6 }]}>
        {automatic ? "Follows your iPhone's Light or Dark setting." : "Turn on to follow your iPhone's Light or Dark setting."}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 12,
    overflow: "hidden",
  },
  options: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 44,
    paddingTop: 20,
    paddingBottom: 16,
  },
  option: {
    alignItems: "center",
  },
  phone: {
    width: 74,
    height: 150,
    borderRadius: 16,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 7,
    alignItems: "flex-start",
    overflow: "hidden",
  },
  island: {
    alignSelf: "center",
    width: 22,
    height: 6,
    borderRadius: 3,
    marginTop: 6,
  },
  bar: {
    height: 4,
    borderRadius: 2,
  },
  miniCard: {
    alignSelf: "stretch",
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 7,
    marginTop: 8,
  },
  miniButton: {
    alignSelf: "stretch",
    height: 12,
    borderRadius: 6,
    marginTop: 8,
  },
  miniTabs: {
    position: "absolute",
    left: 7,
    right: 7,
    bottom: 7,
    height: 16,
    borderRadius: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
  },
  tabDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  sep: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 50,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
});
