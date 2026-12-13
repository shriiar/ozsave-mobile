// modules/theme-snapshot/index.ts
// iOS only. null when the native part isn't in this build (Android, Expo Go, an older dev build).
import { requireOptionalNativeModule } from "expo-modules-core";

type ThemeSnapshotNative = {
  cover(): Promise<boolean>;
  reveal(durationSeconds: number): Promise<void>;
  systemScheme(): Promise<"light" | "dark">;
};

export const ThemeSnapshot = requireOptionalNativeModule<ThemeSnapshotNative>("ThemeSnapshot");
