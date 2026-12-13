import { useEffect, useRef, useState } from "react";
import { useIsFocused } from "@react-navigation/native";
import { useTheme } from "../context/ThemeContext";

// NativeTabs keeps every tab screen mounted at once, so a theme switch
// updates every screen's GlassView `colorScheme`/`tintColor` props
// simultaneously — including tabs that aren't currently visible. On iOS
// 26.1+ that background prop update doesn't take: the native Liquid Glass
// effect renders broken/flat until the view is torn down and recreated.
// (Checked again on iOS 27 with the new crossfade: still the case.)
//
// This hook bumps a key once for a screen that was in the background when the
// theme changed. Spread that key onto the screen's outermost View so React
// tears down and rebuilds the whole GlassView subtree with the current theme
// baked in from creation.
//
// The rebuild runs straight after the crossfade, while the tab is still
// hidden, so going back to it shows it ready with no rebuild flash.
const AFTER_FADE_MS = 450;

export function useRemountOnThemeRefocus(): number {
  const { resolvedTheme } = useTheme();
  const isFocused = useIsFocused();
  const [remountKey, setRemountKey] = useState(0);

  const builtFor = useRef(resolvedTheme);
  const wasFocused = useRef(isFocused);

  // Hidden while the theme changed: rebuild once the crossfade is over
  useEffect(() => {
    if (isFocused || builtFor.current === resolvedTheme) return;
    const t = setTimeout(() => {
      builtFor.current = resolvedTheme;
      setRemountKey((k) => k + 1);
    }, AFTER_FADE_MS);
    return () => clearTimeout(t);
  }, [isFocused, resolvedTheme]);

  // Visible while it changed: its glass updated in place, nothing to do
  useEffect(() => {
    if (isFocused) {
      if (!wasFocused.current && builtFor.current !== resolvedTheme) {
        // Came back before the background rebuild ran
        setRemountKey((k) => k + 1);
      }
      builtFor.current = resolvedTheme;
    }
    wasFocused.current = isFocused;
  }, [isFocused, resolvedTheme]);

  return remountKey;
}
