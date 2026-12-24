// Small taps you feel, like Apple's own apps: a tick when a choice changes, a bump when something is
// removed, a success tap when something saves.
//
// Safe on any build: if this copy of the app was built before haptics were added (an older build getting
// a live update), every call quietly does nothing instead of crashing.
import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";

type HapticsModule = typeof import("expo-haptics");

let mod: HapticsModule | null | undefined;
function haptics(): HapticsModule | null {
    if (mod !== undefined) return mod;
    mod = null;
    if (Platform.OS !== "ios") return null;
    try {
        if (requireOptionalNativeModule("ExpoHaptics")) mod = require("expo-haptics");
    } catch {
        mod = null;
    }
    return mod ?? null;
}

function run(fn: (h: HapticsModule) => Promise<void>) {
    const h = haptics();
    if (!h) return;
    fn(h).catch(() => {});
}

/** A choice changed: a switch, an option, a picked category */
export function tapSelection() {
    run((h) => h.selectionAsync());
}

/** A light physical tap, for a button that does something on the spot */
export function tapLight() {
    run((h) => h.impactAsync(h.ImpactFeedbackStyle.Light));
}

/** Something was removed */
export function tapRemove() {
    run((h) => h.impactAsync(h.ImpactFeedbackStyle.Medium));
}

/** Saved / done */
export function tapSuccess() {
    run((h) => h.notificationAsync(h.NotificationFeedbackType.Success));
}

/** Something went wrong (a save failed, a form has problems) */
export function tapError() {
    run((h) => h.notificationAsync(h.NotificationFeedbackType.Error));
}

/** Needs attention (a confirm before deleting) */
export function tapWarning() {
    run((h) => h.notificationAsync(h.NotificationFeedbackType.Warning));
}
