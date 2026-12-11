// src/lib/ocr.ts
// On-device OCR. Everything else in the app calls readReceiptText(), so the
// underlying library (currently expo-text-extractor: Apple Vision on iOS,
// Google ML Kit on Android) can be swapped without touching any screens.
import { extractTextFromImage, isSupported } from "expo-text-extractor";

export const isOcrSupported = isSupported;

/**
 * Reads all text from an image on the device (no network).
 * Returns trimmed, non-empty lines in the order the OCR engine reports them.
 */
export async function readReceiptText(uri: string): Promise<string[]> {
  if (!isSupported) {
    throw new Error("Text recognition isn't supported on this device.");
  }
  const raw = await extractTextFromImage(uri);
  return raw.map((line) => line.trim()).filter((line) => line.length > 0);
}
