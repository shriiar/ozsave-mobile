// src/modules/receipt/useReceiptScan.ts
import { useCallback, useState } from "react";
import * as ImagePicker from "expo-image-picker";
import { readReceiptPhoto } from "../../lib/ocr";
import {
  appleAiAvailability,
  appleAiFailureCode,
  logScan,
  parseReceiptWithAppleAi,
  prewarmAppleAi,
} from "../../../modules/receipt-ai";
import { joinPictures } from "./combine";
import { AiOutcome, buildReading, itemRows, prepareLines } from "./pipeline";
import { ParsedReceipt, PhotoQuality, RawReceipt } from "./types";

export type ReceiptScanSource = "camera" | "library";

/** The name of the model reading the receipt (shown only in test builds: see useShowScanModel) */
export function engineLabel(engine: "apple-intelligence" | "on-device") {
  return engine === "apple-intelligence" ? "Apple Intelligence" : "On-device reader";
}
export type ReceiptScanStep = "idle" | "reading" | "parsing";

/** Why Apple Intelligence didn't read it, in a few words (test builds only, under the receipt header) */
const WHY_NOT: Record<string, string> = {
  deviceNotEligible: "this device can’t run it",
  appleIntelligenceNotEnabled: "turned off in Settings",
  modelNotReady: "model not downloaded yet",
  unsupportedOS: "needs iOS 26",
  unavailable: "not available",
  assetsMissing: "model files missing",
  assetsUnavailable: "model files missing",
  timeout: "took too long",
  guardrail: "refused by the safety filter",
  contextTooLong: "receipt too long",
  unsupportedLanguage: "language not supported",
};

/** Problems that won't fix themselves in the next minute: don't make every scan wait for them */
const LASTING = new Set(["assetsMissing", "assetsUnavailable", "unsupportedLanguage"]);
const RETRY_AFTER_MS = 5 * 60_000;
let aiOffUntil = 0;
let aiOffReason = "";

/** A backstop over the native time limit (15 s + 0.5 s a row, at most 60 s), so a scan can never hang. */
const aiTimeoutMs = (rows: number) => (Math.min(60, 15 + Math.floor(rows / 2)) + 5) * 1000;
/** The on-device model reads about this many rows well at a time; longer receipts go in parts. */
const AI_CHUNK_ROWS = 40;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`[timeout] no answer after ${ms / 1000}s`)), ms);
    p.then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); reject(e); }
    );
  });
}

/** Apple Intelligence's reading, or why there isn't one. Never throws. */
async function readWithAppleAi(lines: string[]): Promise<AiOutcome | null> {
  const availability = appleAiAvailability();
  if (availability !== "available") return { ok: false, reason: availability };
  if (Date.now() < aiOffUntil) return { ok: false, reason: `${aiOffReason} (not retried yet)` };

  // Just the items part: the header and payment details only cost time
  const rows = itemRows(lines);
  const parts: string[][] = [];
  for (let i = 0; i < rows.length; i += AI_CHUNK_ROWS) parts.push(rows.slice(i, i + AI_CHUNK_ROWS));
  const started = Date.now();
  const raw: RawReceipt = { items: [], adjustments: [] };
  try {
    for (const part of parts) {
      const r = await withTimeout(parseReceiptWithAppleAi(part), aiTimeoutMs(part.length));
      raw.items!.push(...(r.items ?? []));
      raw.adjustments!.push(...(r.adjustments ?? []));
      raw.store = raw.store || r.store;
      raw.date = raw.date || r.date;
      if (r.total) raw.total = r.total;
    }
  } catch (e: any) {
    const code = appleAiFailureCode(e);
    if (LASTING.has(code)) {
      aiOffUntil = Date.now() + RETRY_AFTER_MS;
      aiOffReason = code;
    }
    return { ok: false, reason: code };
  }
  aiOffUntil = 0;
  return { ok: true, raw, seconds: (Date.now() - started) / 1000 };
}

/**
 * Reads the rows with the app's parser always, and with Apple Intelligence when the phone has it, then
 * checks the items against the total (pipeline.ts). Unsure items come back as suggestions.
 */
export async function readReceiptLines(rawLines: string[], quality: PhotoQuality | null = null): Promise<ParsedReceipt> {
  const ai = await readWithAppleAi(prepareLines(rawLines));
  const result = buildReading(rawLines, quality, ai);
  const why = ai && !ai.ok ? ai.reason.split(" ")[0] : null;
  logScan(
    `${result.log} · ${result.items.length} items, ${result.suggestions.length} suggestions, ` +
      `tips: ${result.photoTips.map((t) => t.problem).join(",") || "none"}`
  );
  const { log: _log, ...receipt } = result;
  return {
    ...receipt,
    // Test builds only: which model read it, and why not Apple Intelligence
    debugNote: engineLabel(receipt.engine) + (why ? ` · Apple Intelligence: ${WHY_NOT[why] ?? why}` : ""),
  };
}

/**
 * Photo -> text recognition on the phone -> items, all on the phone (nothing is uploaded).
 * Resolves to null if the user cancels the camera/library.
 */
export function useReceiptScan() {
  const [step, setStep] = useState<ReceiptScanStep>("idle");
  /** The model that will find the items (it can still fall back to the on-device reader) */
  const [model, setModel] = useState<string | null>(null);

  const takePhoto = useCallback(async (source: ReceiptScanSource): Promise<string | null> => {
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
    return result.canceled ? null : result.assets?.[0]?.uri ?? null;
  }, []);

  /**
   * Scan a receipt. With `addTo`, the photo is the rest of a long receipt: its rows are joined to the
   * earlier picture's (rows both show are kept once) and the whole receipt is read again.
   */
  const scan = useCallback(
    async (source: ReceiptScanSource, addTo?: ParsedReceipt | null): Promise<ParsedReceipt | null> => {
      const uri = await takePhoto(source);
      if (!uri) return null;
      try {
        setStep("reading");
        const { lines, quality } = await readReceiptPhoto(uri);
        logScan(`photo: ${describeQuality(quality)}`);
        if (lines.length === 0 && !addTo) {
          logScan("no text in the photo");
          return buildEmpty(quality);
        }
        const all = addTo?.lines?.length ? joinPictures(addTo.lines, lines) : lines;
        if (addTo) logScan(`second picture: ${addTo.lines?.length ?? 0} + ${lines.length} rows -> ${all.length}`);

        const available = appleAiAvailability() === "available" && Date.now() >= aiOffUntil;
        setModel(engineLabel(available ? "apple-intelligence" : "on-device"));
        setStep("parsing");
        return await readReceiptLines(all, quality);
      } finally {
        setStep("idle");
      }
    },
    [takePhoto]
  );

  return { scan, step, model, busy: step !== "idle" };
}

/** The photo's measurements in one short line for the log (numbers only, never receipt text) */
function describeQuality(q: PhotoQuality | null): string {
  if (!q) return "no measurements";
  return Object.entries(q)
    .map(([k, v]) => `${k}=${typeof v === "number" ? Math.round(v * 1000) / 1000 : JSON.stringify(v)}`)
    .join(" ");
}

/** A photo with no writing: no items, just the tip */
function buildEmpty(quality: PhotoQuality | null): ParsedReceipt {
  const { log: _log, ...r } = buildReading([], quality, null);
  return r;
}
