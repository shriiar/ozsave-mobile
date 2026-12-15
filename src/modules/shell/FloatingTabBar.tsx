// src/modules/shell/FloatingTabBar.tsx
//
// The tab bar for iPhones without liquid glass (iOS 18 and older). It copies the iOS 26 look —
// a rounded bar floating above the bottom edge, icons only, a soft capsule behind the current tab —
// with the system frosted blur instead of glass. iOS 26+ keeps the real native tab bar.
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { BlurView } from "expo-blur";
import { SymbolView, type SFSymbol } from "expo-symbols";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";

export const FLOATING_TABS: Record<string, { icon: SFSymbol; selected: SFSymbol; label: string }> = {
  dashboard: { icon: "house", selected: "house.fill", label: "Home" },
  cost: { icon: "receipt", selected: "receipt.fill", label: "Costs" },
  income: { icon: "wallet.pass", selected: "wallet.pass.fill", label: "Income" },
  billing: { icon: "creditcard", selected: "creditcard.fill", label: "Billing" },
  profile: { icon: "person.crop.circle", selected: "person.crop.circle.fill", label: "Profile" },
};

const BAR_H = 62;

export function FloatingTabBar({
  state,
  navigation,
  isDark,
  onReselect,
}: BottomTabBarProps & { isDark: boolean; onReselect: (routeName: string) => void }) {
  const insets = useSafeAreaInsets();
  const iconColor = isDark ? "#94A3B8" : "#64748B";
  const selectedColor = isDark ? "#FFFFFF" : "#0F172A";

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: Math.max(insets.bottom - 12, 12) }]}
    >
      {/* Shadow lives on this outer view: the blur below must clip to its corners, which hides shadows */}
      <View style={[styles.shadow, isDark ? styles.shadowDark : styles.shadowLight]}>
        <BlurView
          intensity={100}
          tint={isDark ? "systemChromeMaterialDark" : "systemChromeMaterialLight"}
          style={[styles.bar, { borderColor: isDark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.06)" }]}
        >
          {state.routes.map((route, index) => {
            const tab = FLOATING_TABS[route.name];
            if (!tab) return null;
            const focused = state.index === index;

            const onPress = () => {
              const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
              if (event.defaultPrevented) return;
              if (focused) onReselect(route.name);
              else navigation.navigate(route.name, route.params);
            };

            return (
              <Pressable
                key={route.key}
                onPress={onPress}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={tab.label}
                style={styles.item}
              >
                <View
                  style={[
                    styles.capsule,
                    focused && { backgroundColor: isDark ? "rgba(255,255,255,0.12)" : "rgba(15,23,42,0.07)" },
                  ]}
                >
                  <SymbolView
                    name={focused ? tab.selected : tab.icon}
                    size={25}
                    tintColor={focused ? selectedColor : iconColor}
                    weight="regular"
                  />
                </View>
              </Pressable>
            );
          })}
        </BlurView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 18, right: 18 },
  shadow: { borderRadius: BAR_H / 2 },
  shadowLight: { shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } },
  shadowDark: { shadowColor: "#000", shadowOpacity: 0.5, shadowRadius: 24, shadowOffset: { width: 0, height: 10 } },
  bar: {
    height: BAR_H,
    borderRadius: BAR_H / 2,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 6,
    borderWidth: StyleSheet.hairlineWidth,
  },
  item: { flex: 1, height: "100%", alignItems: "center", justifyContent: "center" },
  capsule: { width: "100%", height: BAR_H - 12, borderRadius: (BAR_H - 12) / 2, alignItems: "center", justifyContent: "center" },
});
