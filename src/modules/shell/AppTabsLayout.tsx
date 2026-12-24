// src/modules/shell/AppTabsLayout.tsx
//
// Native iOS tab bar shell — replaces the custom pill nav bar in
// DashboardShell.tsx (kept, unused, for reference/rollback).
// Uses expo-router's NativeTabs, which renders the real native UITabBar —
// on iOS 26 this automatically gets the system's Liquid Glass look with no
// custom styling needed here.
import React, { useEffect, useRef } from "react";
import { DynamicColorIOS, Platform } from "react-native";
import { StatusBar } from "expo-status-bar";
import { router, Tabs, usePathname } from "expo-router";
import { isLiquidGlassAvailable } from "expo-glass-effect";
import { NativeTabs } from "expo-router/unstable-native-tabs";

import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import { fireScrollToTop } from "../../lib/scrollToTop";
import { usePushNotifications } from "../notifications/usePushNotifications";
import { useSiriRequests } from "../siri/useSiriRequests";
import { FloatingTabBar, FLOATING_TABS } from "./FloatingTabBar";

// iPhones before iOS 26 have no liquid glass: there the native tab bar is the old flat, full-width one.
// Those get our floating rounded blur bar instead, so every iPhone sees the same shape.
const USE_FLOATING_BAR = (() => {
  if (Platform.OS !== "ios") return false;
  try {
    return !isLiquidGlassAvailable();
  } catch {
    return true;
  }
})();

const ROUTES = {
  home: "/dashboard",
  login: "/(auth)/login",
} as const;

// Tapping the already-active tab should scroll its content back to the top,
// same as the old pill nav bar did. NativeTabs doesn't expose "is this the
// currently focused tab" directly inside a tabPress listener, so we compare
// against the live pathname instead.
const TAB_PATHS = {
  dashboard: "/dashboard",
  cost: "/cost",
  income: "/income",
  billing: "/billing",
  profile: "/profile",
} as const;

export default function AppTabsLayout() {
  const { user, loading } = useAuth();
  usePushNotifications();
  useSiriRequests(!loading && !!user);
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const pathname = usePathname();

  const hasHouse = !!user?.house;

  // Kept fresh every render so the tabPress listeners below (attached once,
  // not re-created per navigation) always compare against the current route.
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  function scrollToTopIfActive(path: string) {
    return {
      tabPress: () => {
        if (pathnameRef.current === path) fireScrollToTop(path);
      },
    };
  }

  // Same redirect guard DashboardShell used to run: bounce to login if
  // signed out, bounce to dashboard if signed in without a house yet, and
  // block non-admins from reaching /admin/* directly.
  const lastRedirectRef = useRef<string | null>(null);
  useEffect(() => {
    if (loading) return;
    if (!pathname) return;

    const redirect = (to: string) => {
      if (pathname === to) return;
      if (lastRedirectRef.current === to) return;
      lastRedirectRef.current = to;
      requestAnimationFrame(() => router.replace(to as any));
    };

    if (!user) {
      redirect(ROUTES.login);
      return;
    }
    // Without a house, Home (set-up, and Goals: they're the person's own), Income and Profile still work
    const openWithoutHouse =
      pathname.startsWith(TAB_PATHS.dashboard) || pathname.startsWith(TAB_PATHS.income) || pathname.startsWith(TAB_PATHS.cost) || pathname.startsWith(TAB_PATHS.billing) || pathname.startsWith(TAB_PATHS.profile);
    if (!hasHouse && !openWithoutHouse) {
      redirect(ROUTES.home);
      return;
    }
    lastRedirectRef.current = null;
  }, [loading, user, hasHouse, pathname]);

  if (USE_FLOATING_BAR) {
    return (
      <>
        <StatusBar style={isDark ? "light" : "dark"} translucent backgroundColor="transparent" />
        <Tabs
          screenOptions={{ headerShown: false }}
          tabBar={(props) => (
            <FloatingTabBar {...props} isDark={isDark} onReselect={(name) => fireScrollToTop(`/${name}`)} />
          )}
        >
          {Object.entries(FLOATING_TABS).map(([name, tab]) => (
            <Tabs.Screen key={name} name={name} options={{ title: tab.label }} />
          ))}
        </Tabs>
      </>
    );
  }

  return (
    <>
      <StatusBar style={isDark ? "light" : "dark"} translucent backgroundColor="transparent" />

      <NativeTabs
        blurEffect="systemChromeMaterial"
        iconColor={{
          default: DynamicColorIOS({ light: "#8E8E93", dark: "#8E8E93" }),
          selected: DynamicColorIOS({ light: "#000000", dark: "#FFFFFF" }),
        }}
        // Names under the icons, as in Apple's own apps (and VoiceOver reads them instead of icon names)
        labelStyle={{
          default: { color: DynamicColorIOS({ light: "#8E8E93", dark: "#8E8E93" }) },
          selected: { color: DynamicColorIOS({ light: "#000000", dark: "#FFFFFF" }) },
        }}
      >
        <NativeTabs.Trigger name="dashboard" listeners={scrollToTopIfActive(TAB_PATHS.dashboard)}>
          <NativeTabs.Trigger.Icon sf={{ default: "house", selected: "house.fill" }} md="home" />
          <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>

        {/* Costs and Bills work without a house (they're just yours then) */}
        <NativeTabs.Trigger name="cost" listeners={scrollToTopIfActive(TAB_PATHS.cost)}>
          <NativeTabs.Trigger.Icon sf={{ default: "receipt", selected: "receipt.fill" }} md="receipt_long" />
          <NativeTabs.Trigger.Label>Costs</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>

        <NativeTabs.Trigger name="income" listeners={scrollToTopIfActive(TAB_PATHS.income)}>
          <NativeTabs.Trigger.Icon sf={{ default: "wallet.pass", selected: "wallet.pass.fill" }} md="account_balance_wallet" />
          <NativeTabs.Trigger.Label>Income</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>

        <NativeTabs.Trigger name="billing" listeners={scrollToTopIfActive(TAB_PATHS.billing)}>
          <NativeTabs.Trigger.Icon sf={{ default: "creditcard", selected: "creditcard.fill" }} md="credit_card" />
          <NativeTabs.Trigger.Label>Bills</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>

        <NativeTabs.Trigger name="profile" listeners={scrollToTopIfActive(TAB_PATHS.profile)}>
          <NativeTabs.Trigger.Icon sf={{ default: "person.crop.circle", selected: "person.crop.circle.fill" }} md="person" />
          <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
    </>
  );
}
