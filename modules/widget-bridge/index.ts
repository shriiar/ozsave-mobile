// modules/widget-bridge/index.ts
// iOS only. null when the native part isn't in this build (Android, Expo Go, an older build).
import { requireOptionalNativeModule, type EventSubscription } from "expo-modules-core";

/** `split`: who pays as picked on the Siri card: "solo", or "paidById:sharedId,sharedId" */
export type SiriRequest = { kind: "cost" | "bill"; said: string; at: number; split?: string };

type WidgetBridgeNative = {
  /** Saves the widget's JSON in the shared App Group (null removes it) and redraws the widget */
  setSummary(appGroup: string, key: string, json: string | null): void;
  /** What was said to "Add a cost / a bill in OzSave", if it's waiting; removed as it's read */
  takeSiriRequest(): SiriRequest | null;
  /** The server the Siri card saves to when it adds a cost with the app closed (null forgets it) */
  setSiriServer(apiBase: string | null): void;
  /** When the Siri card last saved something with the app closed, if it has since this was last asked */
  takeSiriSaved(): number | null;
  /** The app has refreshed after a Siri save: iOS can stop giving it extra background time */
  siriRefreshDone(): void;
  /** A Siri request came in while the app was running, or the Siri card saved a cost */
  addListener(event: "onSiriRequest" | "onSiriSaved", listener: () => void): EventSubscription;
};

export const WidgetBridge = requireOptionalNativeModule<WidgetBridgeNative>("WidgetBridge");
