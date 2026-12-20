// Voice's own settings, on this phone only: which speech engine to use, and what it has learned from this
// person's corrections (learned.ts). Learned words are kept per account, so two people sharing a phone don't
// mix up each other's names.
import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { VoiceEngine } from "../../../modules/voice-listen";
import { remember, type Learned, type Pair } from "./learned";

const ENGINE_KEY = "ozsave_voice_engine";
const learnedKey = (userId: string) => `ozsave_voice_learned_${userId}`;

type State = { engine: VoiceEngine; learned: Learned[]; userId: string | null; loaded: boolean };
let state: State = { engine: "standard", learned: [], userId: null, loaded: false };
const listeners = new Set<(s: State) => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l(state));
}

/** Load the settings for this account (call when the signed-in person is known) */
export async function loadVoice(userId: string | null | undefined) {
  const id = userId ?? null;
  if (state.loaded && state.userId === id) return;
  try {
    const [engine, learned] = await Promise.all([
      AsyncStorage.getItem(ENGINE_KEY),
      id ? AsyncStorage.getItem(learnedKey(id)) : Promise.resolve(null),
    ]);
    const list = learned ? (JSON.parse(learned) as Learned[]) : [];
    set({
      engine: engine === "trained" ? "trained" : "standard",
      learned: Array.isArray(list) ? list.filter((l) => l && typeof l.heard === "string" && typeof l.meant === "string") : [],
      userId: id,
      loaded: true,
    });
  } catch {
    set({ userId: id, loaded: true });
  }
}

export async function setVoiceEngine(engine: VoiceEngine) {
  set({ engine });
  await AsyncStorage.setItem(ENGINE_KEY, engine).catch(() => {});
}

/** Learn fixes (heard → meant) for the signed-in account */
export async function learnFixes(pairs: Pair[]) {
  if (!pairs.length || !state.userId) return;
  const learned = remember(state.learned, pairs);
  set({ learned });
  await AsyncStorage.setItem(learnedKey(state.userId), JSON.stringify(learned)).catch(() => {});
}

/** Forget everything voice has learned for this account */
export async function forgetLearned() {
  set({ learned: [] });
  if (state.userId) await AsyncStorage.removeItem(learnedKey(state.userId)).catch(() => {});
}

export function useVoiceStore(userId?: string | null) {
  const [s, setS] = useState(state);
  useEffect(() => {
    listeners.add(setS);
    if (userId !== undefined) loadVoice(userId);
    return () => {
      listeners.delete(setS);
    };
  }, [userId]);
  return s;
}
