// Receipt reading on the device: text in rows with Apple Vision (iOS 16+), items with Apple
// Intelligence (iOS 26+). On Android, older iPhones or builds
// without the native module, everything here reports "unavailable" and the app uses its own parser.
import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";

export type AppleAiAvailability =
  | "available"
  | "deviceNotEligible"
  | "appleIntelligenceNotEnabled"
  | "modelNotReady"
  | "unavailable"
  | "unsupportedOS";

/** What the model returns, untrusted until normalised. */
export type AppleAiReceipt = {
  store?: string;
  date?: string;
  items?: { name?: string; amount?: number; category?: string }[];
  adjustments?: { label?: string; amount?: number }[];
  total?: number;
};

type ReceiptAiNative = {
  readReceiptRows(uri: string): Promise<string[]>;
  availability(): AppleAiAvailability;
  prewarm(): void;
  parseReceipt(text: string): Promise<string>;
};

const native = Platform.OS === "ios" ? requireOptionalNativeModule<ReceiptAiNative>("ReceiptAi") : null;

/** True when this build can read receipt photos into rows itself (iOS with the native module). */
export const canReadReceiptRows = !!native;

/** Apple Vision text recognition, with each price put back on its item's row. iOS only. */
export async function readReceiptRows(uri: string): Promise<string[]> {
  if (!native) throw new Error("On-device receipt reading isn't available in this build.");
  return native.readReceiptRows(uri);
}

export function appleAiAvailability(): AppleAiAvailability {
  try {
    return native ? native.availability() : "unavailable";
  } catch {
    return "unavailable";
  }
}

export function isAppleAiAvailable(): boolean {
  return appleAiAvailability() === "available";
}

/** Loads the model early (e.g. when the scan menu opens). Does nothing if unavailable. */
export function prewarmAppleAi(): void {
  try {
    native?.prewarm();
  } catch {
    // Not important: the scan just starts a little slower.
  }
}

export async function parseReceiptWithAppleAi(lines: string[]): Promise<AppleAiReceipt> {
  if (!native) throw new Error("Apple Intelligence isn't available on this device.");
  const json = await native.parseReceipt(lines.join("\n"));
  return JSON.parse(json) as AppleAiReceipt;
}
