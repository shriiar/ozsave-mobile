// Voice's own settings, on this phone only: which speech engine to use, and what it has learned from this
// person's corrections (learned.ts). Learned words are kept per account, so two people sharing a phone don't
// mix up each other's names.
import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { VoiceEngine } from "../../../modules/voice-listen";
import { isEveryday } from "./teach";
import { forgetWord, keepTaught, remember, type Learned, type Pair } from "./learned";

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
      learned: Array.isArray(list) ? list.filter((l) => l && typeof l.heard === "string" && typeof l.meant === "string")
            // Fixes learned before everyday words were left alone ("gas" for Xawad): they'd put names in
            .filter((l) => l.heard === l.meant.toLowerCase() || !isEveryday(l.heard)) : [],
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

function saveLearned(learned: Learned[]) {
  set({ learned });
  if (state.userId) AsyncStorage.setItem(learnedKey(state.userId), JSON.stringify(learned)).catch(() => {});
}

/** Learn fixes (heard → meant) for the signed-in account. Returns the words it will now remember, to say so. */
export function learnFixes(fixes: Pair[]): string[] {
  // "some" fixed to "Sam" isn't kept, or "some milk" would turn into "Sam milk" from then on
  const pairs = fixes.filter((p) => !isEveryday(p.heard));
  if (!pairs.length || !state.userId) return [];
  const learned = remember(state.learned, pairs);
  saveLearned(learned);
  // Undoing an earlier fix forgets it, so it isn't in the list
  const kept = pairs.filter((p) => learned.some((l) => l.heard === p.heard.trim().toLowerCase() && l.meant === p.meant.trim()));
  return [...new Set(kept.map((p) => p.meant.trim()))];
}

/** "I’ll remember “Nirob” next time." */
export function rememberedText(words: string[]): string | null {
  if (!words.length) return null;
  return `I’ll remember ${words.map((w) => `“${w}”`).join(" and ")} next time.`;
}

/** A word taught on purpose (Your words), with each wrong version it was heard as */
export function teachWord(word: string, heard: string[]) {
  if (state.userId) saveLearned(keepTaught(state.learned, word, heard));
}

/** Forget one word */
export function removeWord(word: string) {
  saveLearned(forgetWord(state.learned, word));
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
