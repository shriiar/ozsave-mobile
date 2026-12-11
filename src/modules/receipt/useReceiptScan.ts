// src/modules/receipt/useReceiptScan.ts
import { useCallback, useState } from "react";
import * as ImagePicker from "expo-image-picker";
import { readReceiptText } from "../../lib/ocr";
import { ParsedReceipt, ReceiptApi } from "./api";

export type ReceiptScanSource = "camera" | "library";
export type ReceiptScanStep = "idle" | "reading" | "parsing";

/**
 * Photo -> on-device text recognition -> backend (DeepSeek) -> cost items.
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
      return await ReceiptApi.parseReceipt(lines);
    } finally {
      setStep("idle");
    }
  }, []);

  return { scan, step, busy: step !== "idle" };
}
