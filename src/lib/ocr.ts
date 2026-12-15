// src/lib/ocr.ts
// On-device OCR. Everything else in the app calls readReceiptText(), so the engine can change
// without touching any screens:
// - iOS: our own module (Apple Vision), which puts each price back on its item's row;
// - Android, or a build without that module: expo-text-extractor (Google ML Kit / Apple Vision).
import { extractTextFromImage, isSupported } from "expo-text-extractor";
import { canReadReceiptRows, readReceiptRows } from "../../modules/receipt-ai";

export const isOcrSupported = canReadReceiptRows || isSupported;

/**
 * Reads all text from an image on the device (no network).
 * Returns trimmed, non-empty lines, as close to the receipt's rows as the engine allows.
 */
export async function readReceiptText(uri: string): Promise<string[]> {
  let raw: string[] | null = null;
  if (canReadReceiptRows) {
    try {
      raw = await readReceiptRows(uri);
    } catch (e) {
      if (__DEV__) console.warn("[ocr] row reader failed, using expo-text-extractor", e);
    }
  }
  if (!raw) {
    if (!isSupported) throw new Error("Text recognition isn't supported on this device.");
    raw = await extractTextFromImage(uri);
  }
  return raw.map((line) => line.trim()).filter((line) => line.length > 0);
}
