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

/** Measurements of the photo for plain-words tips (see src/modules/receipt/types.ts PhotoQuality) */
export type ReceiptPhotoQuality = Record<string, unknown>;

type ReceiptAiNative = {
  readReceiptRows(uri: string): Promise<string[]>;
  /** Newer builds only: rows plus photo measurements */
  readReceipt?(uri: string): Promise<{ rows: string[]; quality: ReceiptPhotoQuality }>;
  availability(): AppleAiAvailability;
  prewarm(): void;
  parseReceipt(text: string): Promise<string>;
  log?(message: string): void;
  /** Newer builds only */
  parseSpokenCost?(sentence: string, housemates: string[], today: string): Promise<string>;
  prewarmVoice?(): void;
};

/** What the model makes of a spoken sentence, untrusted until checked (src/modules/voice/understand.ts) */
export type AppleAiSpokenCost = {
  name?: string;
  amount?: number;
  category?: string;
  paidBy?: string;
  sharedWith?: string[];
  everyone?: boolean;
  when?: string;
};

const native = Platform.OS === "ios" ? requireOptionalNativeModule<ReceiptAiNative>("ReceiptAi") : null;

/** True when this build can read receipt photos into rows itself (iOS with the native module). */
export const canReadReceiptRows = !!native;

/** Apple Vision text recognition, with each price put back on its item's row. iOS only. */
export async function readReceiptRows(uri: string): Promise<string[]> {
  if (!native) throw new Error("On-device receipt reading isn't available in this build.");
  return native.readReceiptRows(uri);
}

/** Rows plus photo measurements; falls back to rows only on a build without the newer native code. */
export async function readReceiptWithQuality(uri: string): Promise<{ rows: string[]; quality: ReceiptPhotoQuality | null }> {
  if (!native) throw new Error("On-device receipt reading isn't available in this build.");
  if (native.readReceipt) {
    const { rows, quality } = await native.readReceipt(uri);
    return { rows, quality: quality ?? null };
  }
  return { rows: await native.readReceiptRows(uri), quality: null };
}

/**
 * Which reader was used and why, in the device log (Console.app, or `log stream` on the Simulator), in
 * every build, plus the Metro console in development. Never put receipt text in here.
 */
export function logScan(message: string): void {
  if (__DEV__) console.log(`[receipt] ${message}`);
  try {
    native?.log?.(message);
  } catch {
    // Logging must never break a scan
  }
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

/** The code at the start of a native failure: "[assetsMissing] ..." -> "assetsMissing" */
export function appleAiFailureCode(error: unknown): string {
  const message = String((error as any)?.message ?? error ?? "");
  return message.match(/\[([A-Za-z]+)\]/)?.[1] ?? (/isn.t available/i.test(message) ? "unavailable" : "failed");
}

/** True when this build and phone can read spoken sentences with Apple Intelligence */
export function canUnderstandSpeech(): boolean {
  return !!native?.parseSpokenCost && isAppleAiAvailable();
}

/** Loads the model when the mic opens, so the sentence is read quickly after Done */
export function prewarmVoiceAi(): void {
  try {
    native?.prewarmVoice?.();
  } catch {
    // Only slower
  }
}

export async function parseSpokenCostWithAppleAi(sentence: string, housemates: string[], today: string): Promise<AppleAiSpokenCost> {
  if (!native?.parseSpokenCost) throw new Error("Apple Intelligence isn't available on this device.");
  const json = await native.parseSpokenCost(sentence, housemates, today);
  return JSON.parse(json) as AppleAiSpokenCost;
}
