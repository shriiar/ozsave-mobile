// src/context/ThemeContext.tsx
// Light, Dark or System ("Automatic"). The choice is saved on the phone and applied to the native
// window too, so the tab bar, alerts and glass change in the same frame as our own screens.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Appearance } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ThemeSnapshot } from "../../modules/theme-snapshot";

type Theme = "light" | "dark" | "system";
type Scheme = "light" | "dark";

type ThemeCtx = {
  theme: Theme;
  resolvedTheme: Scheme;
  setTheme: (t: Theme) => void;
  mounted: boolean;
};

const STORAGE_KEY = "theme";
const Ctx = createContext<ThemeCtx | null>(null);

const asScheme = (s: string | null | undefined): Scheme => (s === "dark" ? "dark" : "light");

function resolveTheme(theme: Theme, system: Scheme): Scheme {
  return theme === "system" ? system : theme;
}

// Light <-> dark as iOS does it: a picture of the screen goes on top, the colours change
// underneath, and the picture fades away.
const FADE_SECONDS = 0.3;
let fading = false;

/** Let React draw the new theme, and the native views (glass, tab bar) catch up, before revealing it. */
function afterNextPaint(fn: () => void) {
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(fn, 40)));
}

/** Runs apply() under a crossfade. Without the native module (Android) the change is instant. */
function crossfade(apply: () => void) {
  if (!ThemeSnapshot || fading) {
    apply();
    return;
  }
  fading = true;
  ThemeSnapshot.cover()
    .then((covered) => {
      apply();
      if (!covered) {
        fading = false;
        return;
      }
      afterNextPaint(() => {
        ThemeSnapshot!.reveal(FADE_SECONDS).finally(() => {
          fading = false;
        });
      });
    })
    .catch(() => {
      apply();
      fading = false;
    });
}

/**
 * The iPhone's own setting. React Native only sees the window, which we force to Light or Dark when
 * the user picks one, so ask the native module (it reads the screen). Without it (Android, or a
 * build that doesn't have it), fall back to what React Native last reported.
 */
async function readSystemScheme(fallback: Scheme): Promise<Scheme> {
  if (!ThemeSnapshot) return fallback;
  try {
    return asScheme(await ThemeSnapshot.systemScheme());
  } catch {
    return fallback;
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);
  const [theme, setThemeState] = useState<Theme>("system");
  const [systemScheme, setSystemScheme] = useState<Scheme>(() => asScheme(Appearance.getColorScheme()));

  const resolvedTheme = resolveTheme(theme, systemScheme);

  const themeRef = useRef(theme);
  themeRef.current = theme;
  const resolvedRef = useRef(resolvedTheme);
  resolvedRef.current = resolvedTheme;
  const systemRef = useRef(systemScheme);
  systemRef.current = systemScheme;

  // Saved choice and the real system setting, before the first screen draws
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const saved = (await AsyncStorage.getItem(STORAGE_KEY)) as Theme | null;
        const system = await readSystemScheme(systemRef.current);
        if (!alive) return;
        setSystemScheme(system);
        setThemeState(saved === "light" || saved === "dark" ? saved : "system");
      } catch {
        // keep the defaults
      } finally {
        if (alive) setMounted(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Native UI (NativeTabs bar, alerts, action sheets, glass) follows the window's style.
  // Only re-run when the choice changes: re-applying "unspecified" when the system flips would undo it.
  useEffect(() => {
    if (!mounted) return;
    Appearance.setColorScheme(theme === "system" ? "unspecified" : theme);
  }, [mounted, theme]);

  /** The system scheme changed: crossfade if the user can see it, like iOS does. */
  const takeSystemScheme = useCallback((next: Scheme) => {
    if (next === systemRef.current) return;
    const visible = themeRef.current === "system" && next !== resolvedRef.current;
    if (visible && AppState.currentState === "active") crossfade(() => setSystemScheme(next));
    else setSystemScheme(next);
  }, []);

  // React Native's events are only true while the window isn't forced, i.e. in Automatic mode
  useEffect(() => {
    const sub = Appearance.addChangeListener(({ colorScheme }) => {
      if (themeRef.current !== "system") return;
      if (colorScheme !== "light" && colorScheme !== "dark") return;
      takeSystemScheme(colorScheme);
    });
    return () => sub.remove();
  }, [takeSystemScheme]);

  // A change made while the app was in the background sends no event, so check on return
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active" || themeRef.current !== "system") return;
      readSystemScheme(systemRef.current).then((s) => {
        if (s !== systemRef.current) setSystemScheme(s); // the screen is already showing it, no fade
      });
    });
    return () => sub.remove();
  }, []);

  const setTheme = useCallback((t: Theme) => {
    (async () => {
      const system = t === "system" ? await readSystemScheme(systemRef.current) : systemRef.current;
      const apply = () => {
        setSystemScheme(system);
        setThemeState(t);
        AsyncStorage.setItem(STORAGE_KEY, t).catch(() => {});
      };
      // Only animate when what's on screen actually changes
      if (resolveTheme(t, system) !== resolvedRef.current) crossfade(apply);
      else apply();
    })();
  }, []);

  const value = useMemo(
    () => ({ theme, resolvedTheme, setTheme, mounted }),
    [theme, resolvedTheme, setTheme, mounted]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useTheme must be used inside ThemeProvider");
  return v;
}
