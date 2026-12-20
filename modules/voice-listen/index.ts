// Live speech to text with Apple's SpeechAnalyzer (iOS 26+), on the phone only. Keeps listening through
// pauses until stop(). Older iPhones, Android and builds without this native module get `null` here, and
// the app uses expo-speech-recognition instead.
import { Platform } from "react-native";
import { requireOptionalNativeModule, type EventSubscription } from "expo-modules-core";

type Events = {
  onText: (e: { text: string }) => void;
  onLevel: (e: { level: number }) => void;
  onEnd: (e: { text: string }) => void;
  onError: (e: { code: string; message: string }) => void;
};

export type VoiceEngine = "standard" | "trained";

type VoiceListenNative = {
  isAvailable(): boolean;
  /** engine: "standard" (Apple's newest model) or "trained" (learns this person's words). words: to listen out for */
  start(lang: string, engine: VoiceEngine, words: string[]): Promise<void>;
  /** Build the trained engine's vocabulary on the phone (cached until the words change) */
  train(names: string[], items: string[], phrases: string[], lang: string): Promise<"full" | "words" | "none">;
  stop(): Promise<void>;
  cancel(): void;
  addListener<K extends keyof Events>(name: K, listener: Events[K]): EventSubscription;
};

const native = Platform.OS === "ios" ? requireOptionalNativeModule<VoiceListenNative>("VoiceListen") : null;

function available(): boolean {
  try {
    return !!native && native.isAvailable();
  } catch {
    return false;
  }
}

/** Apple's newer speech model, or null when this phone or build can't run it */
export const voiceListen: VoiceListenNative | null = available() ? native : null;
