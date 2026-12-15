// src/modules/receipt/useReceiptScan.ts
import { useCallback, useState } from "react";
import * as ImagePicker from "expo-image-picker";
import { readReceiptText } from "../../lib/ocr";
import { appleAiAvailability, isAppleAiAvailable, parseReceiptWithAppleAi, prewarmAppleAi } from "../../../modules/receipt-ai";
import { groupReceiptLines, parseReceiptLocally } from "./localParser";
import { addsUp, dropRepeatedItems, keepItemsOnReceipt, normalizeReceipt, stripSensitiveLines } from "./normalize";
import { ParsedReceipt } from "./types";

export type ReceiptScanSource = "camera" | "library";

/** The name of the model reading the receipt (shown only in test builds: see useShowScanModel) */
export function engineLabel(engine: "apple-intelligence" | "on-device") {
  return engine === "apple-intelligence" ? "Apple Intelligence" : "On-device reader";
}
export type ReceiptScanStep = "idle" | "reading" | "parsing";

/** Apple Intelligence stops itself after 20s; this is the backstop so a scan can never hang. */
const AI_TIMEOUT_MS = 25_000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`no answer after ${ms / 1000}s`)), ms);
    p.then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); reject(e); }
    );
  });
}

/**
 * Reads the lines with Apple Intelligence when the phone has it, and with the app's own parser always.
 * Apple Intelligence wins, unless its items don't add up to the receipt total and the parser's do.
 * Gaps in one (store, date, total) are filled from the other.
 */
export async function readReceiptLines(rawLines: string[]): Promise<ParsedReceipt> {
  // One row per product (quantity / weight lines joined to their product), for both readers
  const lines = groupReceiptLines(stripSensitiveLines(rawLines));
  const localRaw = parseReceiptLocally(lines);
  const local = normalizeReceipt(localRaw, "on-device");
  const note = (r: ParsedReceipt, why: string): ParsedReceipt => {
    if (__DEV__) console.log(`[receipt] ${why}\n${lines.join("\n")}`);
    // Just the model that read it; the reason stays in the console
    return { ...r, debugNote: engineLabel(r.engine) };
  };

  const availability = appleAiAvailability();
  if (availability !== "available") return note(local, `On-device parser · Apple Intelligence: ${availability}`);

  let ai: ParsedReceipt;
  const started = Date.now();
  try {
    const aiRaw = await withTimeout(parseReceiptWithAppleAi(lines), AI_TIMEOUT_MS);
    ai = normalizeReceipt(
      {
        ...aiRaw,
        items: dropRepeatedItems(keepItemsOnReceipt(aiRaw.items ?? [], lines), lines),
        store: aiRaw.store || localRaw.store,
        date: aiRaw.date || localRaw.date,
        total: aiRaw.total || localRaw.total,
      },
      "apple-intelligence"
    );
  } catch (e: any) {
    // Always the case in the Simulator: Apple Intelligence only runs on a real phone
    if (__DEV__) console.log("[receipt] Apple Intelligence failed:", e?.message ?? String(e));
    return note(local, "On-device parser · Apple Intelligence couldn't run here");
  }
  const secs = ((Date.now() - started) / 1000).toFixed(1);

  if (!ai.items.length) return note(local, `On-device parser · Apple Intelligence found no items (${secs}s)`);
  if (!addsUp(ai) && addsUp(local)) {
    return note(local, `On-device parser · Apple Intelligence didn't add up (${ai.calculatedTotal} vs ${ai.total}, ${secs}s)`);
  }
  return note(ai, `Apple Intelligence (${secs}s)`);
}

/**
 * Photo -> text recognition on the phone -> items, all on the phone (nothing is uploaded).
 * Resolves to null if the user cancels the camera/library.
 */
export function useReceiptScan() {
  const [step, setStep] = useState<ReceiptScanStep>("idle");
  /** The model that will find the items (it can still fall back to the on-device reader) */
  const [model, setModel] = useState<string | null>(null);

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
        throw Object.assign(new Error("There’s no writing in that photo. If it’s a receipt, try again closer, with good light."), {
          nothingToScan: true,
        });
      }

      setModel(engineLabel(isAppleAiAvailable() ? "apple-intelligence" : "on-device"));
      setStep("parsing");
      return await readReceiptLines(lines);
    } finally {
      setStep("idle");
    }
  }, []);

  return { scan, step, model, busy: step !== "idle" };
}
