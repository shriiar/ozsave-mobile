// src/lib/saveFailed.ts
// When a change that already showed on screen (an instant save) couldn't be saved on the server: the
// change has been put back, and a banner at the top says why, with "Try again" when there's something to
// try again. Tapping the banner does the trying again; swiping it up closes it.
import Toast from "react-native-toast-message";

/** Why a save failed, in plain words */
export function saveErrorText(err: any): string {
    // No answer at all (fetch itself failed): offline, or the server didn't respond
    if (!err?.response) return "No internet, or the server didn't answer.";
    // The server's form checks: { message: "Validation failed", errorInfo: [{ constraints: { max: "Amount must be…" } }] }
    const checks = err?.response?.data?.errorInfo;
    const firstCheck = Array.isArray(checks) ? Object.values(checks[0]?.constraints ?? {})[0] : null;
    if (typeof firstCheck === "string" && firstCheck.trim()) return firstCheck.trim();
    const raw = err?.response?.data?.message ?? err?.message;
    const msg = Array.isArray(raw) ? raw.filter(Boolean).join(" ") : raw;
    if (typeof msg === "string" && msg.trim() && !/^Request failed/i.test(msg.trim())) return msg.trim();
    return err?.response?.status >= 500 ? "Something went wrong on the server." : "Something went wrong.";
}

/** The banner: title like "Couldn't save Woolworths"; onRetry adds "Try again" (tap the banner). */
export function showSaveFailed(title: string, err: unknown, onRetry?: () => void) {
    Toast.show({
        type: "error",
        text1: title,
        text2: saveErrorText(err),
        position: "top",
        visibilityTime: onRetry ? 8000 : 5000,
        props: onRetry ? { action: "Try again" } : undefined,
        onPress: () => {
            Toast.hide();
            onRetry?.();
        },
    });
}
