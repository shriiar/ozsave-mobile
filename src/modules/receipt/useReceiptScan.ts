// src/modules/receipt/useReceiptScan.ts
import { useCallback, useState } from "react";
import * as ImagePicker from "expo-image-picker";
import { readReceiptText } from "../../lib/ocr";
import { isAppleAiAvailable, parseReceiptWithAppleAi, prewarmAppleAi } from "../../../modules/receipt-ai";
import { parseReceiptLocally } from "./localParser";
import { addsUp, normalizeReceipt, stripSensitiveLines } from "./normalize";
import { ParsedReceipt } from "./types";

export type ReceiptScanSource = "camera" | "library";
export type ReceiptScanStep = "idle" | "reading" | "parsing";

/**
 * Reads the lines with Apple Intelligence when the phone has it, and with the app's own parser always.
 * Apple Intelligence wins, unless its items don't add up to the receipt total and the parser's do.
 * Gaps in one (store, date, total) are filled from the other.
 */
export async function readReceiptLines(rawLines: string[]): Promise<ParsedReceipt> {
  const lines = stripSensitiveLines(rawLines);
  const localRaw = parseReceiptLocally(lines);
  const local = normalizeReceipt(localRaw, "on-device");

  if (!isAppleAiAvailable()) return local;

  let ai: ParsedReceipt;
  try {
    const aiRaw = await parseReceiptWithAppleAi(lines);
    ai = normalizeReceipt(
      {
        ...aiRaw,
        store: aiRaw.store || localRaw.store,
        date: aiRaw.date || localRaw.date,
        total: aiRaw.total || localRaw.total,
      },
      "apple-intelligence"
    );
  } catch (e) {
    if (__DEV__) console.warn("[receipt] Apple Intelligence failed, using the on-device parser", e);
    return local;
  }

  if (!ai.items.length) return local;
  if (!addsUp(ai) && addsUp(local)) return local;
  return ai;
}

/**
 * Photo -> text recognition on the phone -> items, all on the phone (nothing is uploaded).
 * Resolves to null if the user cancels the camera/library.
 */
export function useReceiptScan() {
  const [step, setStep] = useState<ReceiptScanStep>("idle");

  const scan = useCallback(async (source: ReceiptScanSource): Promise<ParsedReceipt | null> => {
    const perm =
      source === "camera"
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!perm.granted) {
      throw new Error(
        source === "camera"
          ? "Camera access is off. Turn it on in Settings to scan receipts."
          : "Photo access is off. Turn it on in Settings to pick a receipt."
      );
    }

    // Load the model while the camera is open, so reading starts quicker.
    prewarmAppleAi();

    // Full photo, no square crop: long receipts need every pixel.
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], allowsEditing: false, quality: 1 };
    const result =
      source === "camera"
        ? await ImagePicker.launchCameraAsync(opts)
        : await ImagePicker.launchImageLibraryAsync(opts);

    if (result.canceled || !result.assets?.[0]?.uri) return null;

    try {
      setStep("reading");
      const lines = await readReceiptText(result.assets[0].uri);
      if (lines.length === 0) {
        throw new Error("No text found in that photo. Try again closer, with good light.");
      }

      setStep("parsing");
      return await readReceiptLines(lines);
    } finally {
      setStep("idle");
    }
  }, []);

  return { scan, step, busy: step !== "idle" };
}
