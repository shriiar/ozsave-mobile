import "react-native-gesture-handler";

import React, { useEffect, useState } from "react";
import { Stack } from "expo-router/stack";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { View, StyleSheet } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import * as SplashScreen from "expo-splash-screen";

import { QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider, useAuth } from "../src/context/AuthContext";
import { ThemeProvider, useTheme } from "../src/context/ThemeContext";
import { BlockingProvider } from "../src/components/BlockingOverlay";

import Toast from "react-native-toast-message";
import { createToastConfig } from "../src/components/toastConfig";
import { queryClient, initQueryPersistence } from "../src/lib/queryClient";
import { setupReactQueryAppState } from "../src/config/reactQueryFocus";

// Lets queries that ask for it (refetchOnWindowFocus) reload when the app comes back to the front
setupReactQueryAppState();

SplashScreen.preventAutoHideAsync().catch(() => {});
// The splash fades into the app instead of cutting to it
SplashScreen.setOptions({ fade: true, duration: 350 });

/**
 * Hides the splash once we know who's signed in, whichever page the app opens on. It used to happen only on
 * the start page, so opening a closed app from the Home Screen widget (ozsave://dashboard goes straight to
 * the Dashboard) left the splash up for good.
 */
function useHideSplashWhenReady() {
  const { loading } = useAuth();
  useEffect(() => {
    if (!loading) SplashScreen.hideAsync().catch(() => {});
  }, [loading]);
}

function AppShell() {
  useHideSplashWhenReady();
  const insets = useSafeAreaInsets();
  const { resolvedTheme } = useTheme();

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: resolvedTheme === "dark" ? "#000000" : "#ffffff" }
      ]}
    >
      <Stack
        screenOptions={{
          headerShown: false,
          animation: "fade",
          gestureEnabled: false,
          animationDuration: 260,
          contentStyle: { backgroundColor: resolvedTheme === "dark" ? "#000000" : "#ffffff" },
        }}
      />

      <Toast config={createToastConfig(resolvedTheme)} topOffset={insets.top + 10} />
    </View>
  );
}

export default function RootLayout() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let mounted = true;

    (async () => {
      try {
        await initQueryPersistence();
      } finally {
        if (mounted) setReady(true);
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  if (!ready) {
    // Native splash screen (icon on flat background) stays on top until this
    // resolves — no JS loading UI needed.
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={queryClient}>
        <SafeAreaProvider>
          <ThemeProvider>
            <AuthProvider>
              <BlockingProvider>
                <AppShell />
              </BlockingProvider>
            </AuthProvider>
          </ThemeProvider>
        </SafeAreaProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});