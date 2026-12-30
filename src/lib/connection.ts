// src/lib/connection.ts
// Whether the phone can reach the server right now, without a native internet-status module: a request that
// gets no answer at all marks the app offline, and from then on a small check asks the server every few
// seconds (and whenever the app comes back to the front) until it answers. Any answer, even "not signed in",
// means it's back. React Query listens to this: new things saved while offline wait, and are sent the moment
// the server answers again (see offlineSaves.ts).
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { onlineManager } from "@tanstack/react-query";

let probing = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let delay = 3000;
let baseFor: (() => Promise<string | undefined>) | null = null;

/** Where to send the check: set by api.ts, so this file doesn't depend on it */
export function setConnectionCheckBase(fn: () => Promise<string | undefined>) {
    baseFor = fn;
}

/** A request got an answer (any status): the server can be reached */
export function markAnswered() {
    if (!onlineManager.isOnline()) onlineManager.setOnline(true);
    stopChecking();
}

/** A request got no answer at all: treat the app as offline and start checking for the way back */
export function markNoAnswer() {
    if (onlineManager.isOnline()) onlineManager.setOnline(false);
    startChecking();
}

function stopChecking() {
    if (timer) clearTimeout(timer);
    timer = null;
    delay = 3000;
}

function startChecking() {
    if (timer || probing) return;
    timer = setTimeout(check, delay);
}

/** One check: any answer from the server means online; none means wait a little longer and try again */
async function check() {
    timer = null;
    if (onlineManager.isOnline() || probing) return;
    probing = true;
    try {
        const base = baseFor ? await baseFor() : undefined;
        if (!base) return;
        const ctrl = new AbortController();
        const cut = setTimeout(() => ctrl.abort(), 6000);
        try {
            await fetch(`${base}/goals`, { method: "GET", signal: ctrl.signal });
            markAnswered();
            return;
        } catch {
            // still no answer
        } finally {
            clearTimeout(cut);
        }
    } finally {
        probing = false;
    }
    // Back off gently: 3 s, 5 s, 8 s … up to 20 s between checks
    delay = Math.min(Math.round(delay * 1.6), 20000);
    startChecking();
}

/** Check straight away (the app came back to the front, or someone tapped to try) */
export function checkConnectionNow() {
    if (onlineManager.isOnline()) return;
    if (timer) clearTimeout(timer);
    timer = null;
    void check();
}

/** Start listening: the app starts out assuming it's online; the first unanswered request says otherwise */
export function setupConnection() {
    onlineManager.setEventListener(() => () => {});
    onlineManager.setOnline(true);
    AppState.addEventListener("change", (state) => {
        if (state === "active") checkConnectionNow();
    });
}

/** True while the server can be reached (as far as the app knows) */
export function useIsOnline(): boolean {
    return useSyncExternalStore(
        (cb) => onlineManager.subscribe(cb),
        () => onlineManager.isOnline(),
        () => true
    );
}
