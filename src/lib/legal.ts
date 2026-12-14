// src/lib/legal.ts
// The privacy policy is a page on the production server (also the address given to App Store Connect).
// Always the real server's page, even when a dev build is pointed at the local test server.
import * as WebBrowser from "expo-web-browser";

const BASE = (process.env.EXPO_PUBLIC_API_BASE_URL || "https://ozsave-back.onrender.com/api").replace(/\/+$/, "");

export const PRIVACY_URL = `${BASE}/privacy`;

/** Opens the privacy policy in an in-app browser sheet. */
export function openPrivacyPolicy() {
    return WebBrowser.openBrowserAsync(PRIVACY_URL, {
        presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
    }).catch(() => {});
}
