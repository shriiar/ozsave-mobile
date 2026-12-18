// src/lib/ocr.ts
// On-device OCR. Everything else in the app calls readReceiptText(), so the engine can change
// without touching any screens:
// - iOS: our own module (Apple Vision), which puts each price back on its item's row;
// - Android, or a build without that module: expo-text-extractor (Google ML Kit / Apple Vision).
import { extractTextFromImage, isSupported } from "expo-text-extractor";
import { canReadReceiptRows, logScan, readReceiptWithQuality } from "../../modules/receipt-ai";
import type { PhotoQuality } from "../modules/receipt/types";

export const isOcrSupported = canReadReceiptRows || isSupported;

/**
 * Reads all text from an image on the device (no network), plus measurements of the photo for tips
 * (iOS only; null elsewhere). Lines are trimmed, non-empty, as close to the receipt's rows as the engine allows.
 */
export async function readReceiptPhoto(uri: string): Promise<{ lines: string[]; quality: PhotoQuality | null }> {
  let raw: string[] | null = null;
  let quality: PhotoQuality | null = null;
  if (canReadReceiptRows) {
    try {
      const read = await readReceiptWithQuality(uri);
      raw = read.rows;
      quality = read.quality as PhotoQuality | null;
    } catch (e: any) {
      logScan(`row reader failed, using expo-text-extractor: ${e?.message ?? e}`);
    }
  }
  if (!raw) {
    if (!isSupported) throw new Error("Text recognition isn't supported on this device.");
    raw = await extractTextFromImage(uri);
  }
  return { lines: raw.map((line) => line.trim()).filter((line) => line.length > 0), quality };
}

/** Lines only (older callers) */
export async function readReceiptText(uri: string): Promise<string[]> {
  return (await readReceiptPhoto(uri)).lines;
}
