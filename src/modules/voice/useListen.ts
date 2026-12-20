/**
 * Listening for a spoken cost, on the phone only. It keeps listening through pauses until you tap Done.
 *
 * Two engines:
 * - iOS 26+: modules/voice-listen (SpeechAnalyzer), with a choice of two (voiceStore.ts, set in Profile):
 *   "standard", Apple's newest model, best with everyday words but deaf to custom words (names are matched
 *   afterwards by sound, names.ts); or "trained", Apple's dictation model with a vocabulary built on the phone
 *   from the housemates' names, usual costs and the words this person has corrected (trainVoice).
 * - Older iPhones: Apple's older on-device recognizer (expo-speech-recognition), with housemates' names
 *   and your usual cost names as custom words. On-device is required; a patch in patches/ makes the request
 *   fail rather than fall back to Apple's servers.
 * Neither engine in this build (Android, old builds): `available` is false and the panel is typing only.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";
import { voiceListen, type VoiceEngine } from "../../../modules/voice-listen";
import { prewarmVoiceAi } from "../../../modules/receipt-ai";

type SpeechModule = typeof import("expo-speech-recognition").ExpoSpeechRecognitionModule;

let speech: SpeechModule | null = null;
if (Platform.OS === "ios" && requireOptionalNativeModule("ExpoSpeechRecognition")) {
    try {
        speech = require("expo-speech-recognition").ExpoSpeechRecognitionModule as SpeechModule;
    } catch {
        speech = null;
    }
}

/** Apple's older recognizer takes up to 100 custom words */
const MAX_WORDS = 100;
/** A spoken cost is a sentence or two: stop on our own after this long */
const MAX_LISTEN_MS = 2 * 60 * 1000;

export type ListenProblem =
    /** Microphone or speech recognition was turned off for OzSave */
    | "denied"
    /** Nothing was heard */
    | "nothing"
    /** Anything else: another app took the mic, a call came in, the recognizer was busy */
    | "failed";

function dedupe(words: string[], max: number): string[] {
    const seen = new Set<string>();
    return words
        .map((w) => String(w ?? "").trim())
        .filter((w) => w && w.length <= 40 && !seen.has(w.toLowerCase()) && !!seen.add(w.toLowerCase()))
        .slice(0, max);
}

function phoneLanguage(): string {
    try {
        const tag = Intl.DateTimeFormat().resolvedOptions().locale ?? "";
        if (/^en[-_]/i.test(tag)) return tag.replace("_", "-");
    } catch {
        // fall through
    }
    return "en-AU";
}

function olderOnDevice(): boolean {
    if (!speech) return false;
    try {
        return speech.isRecognitionAvailable() && speech.supportsOnDeviceRecognition();
    } catch {
        return false;
    }
}

/**
 * Build the trained engine's vocabulary on the phone. Cheap to call again: it's rebuilt only when the words
 * change. Resolves to "full", "words" (contextual strings only) or "none".
 */
export async function trainVoice(names: string[], items: string[], learned: string[]): Promise<string> {
    if (!voiceListen) return "none";
    try {
        return await voiceListen.train(names, items, learned, phoneLanguage());
    } catch {
        return "none";
    }
}

/** This phone has the choice of the standard and the trained engine */
export const canChooseVoiceEngine = !!voiceListen;

export function useListen({
    words,
    choice = "standard",
    onHeard,
    onDone,
}: {
    /** Names and words to listen out for: housemates first, then learned words, then usual cost names */
    words: string[];
    /** iOS 26+: which engine */
    choice?: VoiceEngine;
    /** Live words while talking */
    onHeard: (text: string) => void;
    /** The finished sentence (empty if nothing was heard) */
    onDone: (text: string) => void;
}) {
    const [engine] = useState<"new" | "old" | null>(() => (voiceListen ? "new" : olderOnDevice() ? "old" : null));
    const [listening, setListening] = useState(false);
    /** 0–1, how loud it hears you, for the moving bars */
    const [level, setLevel] = useState(0);
    const [problem, setProblem] = useState<ListenProblem | null>(null);
    /** Development builds only: the engine's own error, to see why it failed */
    const [detail, setDetail] = useState<string | null>(null);

    const activeRef = useRef(false);
    const failedRef = useRef(false);
    /** Older engine: what's settled so far; both: everything heard so far */
    const committedRef = useRef("");
    const heardRef = useRef("");
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const callbacks = useRef({ onHeard, onDone });
    callbacks.current = { onHeard, onDone };

    const clearTimer = () => {
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = null;
    };

    const finishWith = useCallback((text: string) => {
        if (!activeRef.current) return;
        activeRef.current = false;
        clearTimer();
        setListening(false);
        setLevel(0);
        const said = text.trim();
        if (!said && !failedRef.current) setProblem("nothing");
        callbacks.current.onDone(said);
    }, []);

    const fail = useCallback((code: string, message: string) => {
        if (!activeRef.current) return;
        if (__DEV__) setDetail(`${code}: ${message}`);
        failedRef.current = true;
        setProblem(code === "not-allowed" ? "denied" : code === "no-speech" ? "nothing" : "failed");
    }, []);

    // The newer engine
    useEffect(() => {
        if (engine !== "new" || !voiceListen) return;
        const subs = [
            voiceListen.addListener("onText", (e) => {
                if (!activeRef.current) return;
                heardRef.current = e.text ?? "";
                callbacks.current.onHeard(heardRef.current);
            }),
            voiceListen.addListener("onLevel", (e) => {
                if (activeRef.current) setLevel(Math.max(0, Math.min(1, e.level ?? 0)));
            }),
            voiceListen.addListener("onError", (e) => fail(e.code ?? "failed", e.message ?? "")),
            voiceListen.addListener("onEnd", (e) => finishWith(e.text ?? heardRef.current)),
        ];
        return () => subs.forEach((s) => s.remove());
    }, [engine, fail, finishWith]);

    // The older engine
    useEffect(() => {
        if (engine !== "old" || !speech) return;
        const subs = [
            speech.addListener("result", (e) => {
                if (!activeRef.current) return;
                const part = e.results?.[0]?.transcript ?? "";
                // In continuous mode iOS can start a fresh piece after a pause: keep the earlier pieces
                if (e.isFinal) {
                    committedRef.current = [committedRef.current, part].filter(Boolean).join(" ");
                    heardRef.current = committedRef.current;
                } else {
                    heardRef.current = [committedRef.current, part].filter(Boolean).join(" ");
                }
                callbacks.current.onHeard(heardRef.current);
            }),
            speech.addListener("volumechange", (e) => {
                if (activeRef.current) setLevel(Math.max(0, Math.min(1, e.value / 10)));
            }),
            speech.addListener("error", (e) => {
                if (e.error === "aborted") return;
                fail(e.error, e.message);
            }),
            speech.addListener("end", () => finishWith(heardRef.current)),
        ];
        return () => subs.forEach((s) => s.remove());
    }, [engine, fail, finishWith]);

    /** Done: stop listening and use what was heard */
    const stop = useCallback(() => {
        if (!activeRef.current) return;
        clearTimer();
        try {
            if (engine === "new") voiceListen?.stop().catch(() => finishWith(heardRef.current));
            else speech?.stop();
        } catch {
            finishWith(heardRef.current);
        }
    }, [engine, finishWith]);

    /** Cancel: stop without using it */
    const cancel = useCallback(() => {
        if (!activeRef.current) return;
        activeRef.current = false;
        clearTimer();
        setListening(false);
        setLevel(0);
        try {
            if (engine === "new") voiceListen?.cancel();
            else speech?.abort();
        } catch {
            // already stopped
        }
    }, [engine]);

    // Leaving the screen stops it
    useEffect(() => () => cancel(), [cancel]);

    const start = useCallback(async () => {
        if (!engine || activeRef.current) return;
        setProblem(null);
        setDetail(null);
        prewarmVoiceAi();
        // Microphone and speech recognition, asked once by iOS
        if (speech) {
            const perms = await speech.requestPermissionsAsync().catch(() => null);
            if (!perms?.granted) {
                setProblem("denied");
                return;
            }
        }
        heardRef.current = "";
        committedRef.current = "";
        failedRef.current = false;
        activeRef.current = true;
        setListening(true);
        timerRef.current = setTimeout(() => stop(), MAX_LISTEN_MS);
        try {
            if (engine === "new") {
                await voiceListen!.start(phoneLanguage(), choice, dedupe(words, MAX_WORDS));
            } else {
                if (!olderOnDevice()) throw new Error("on-device recognition not available");
                const contextualStrings = dedupe(words, MAX_WORDS);
                speech!.start({
                    lang: phoneLanguage(),
                    interimResults: true,
                    // Keeps listening through pauses, until Done
                    continuous: true,
                    requiresOnDeviceRecognition: true,
                    addsPunctuation: true,
                    contextualStrings,
                    iosTaskHint: "dictation",
                    volumeChangeEventOptions: { enabled: true, intervalMillis: 120 },
                });
            }
        } catch (e: any) {
            if (__DEV__) setDetail(String(e?.message ?? e));
            activeRef.current = false;
            clearTimer();
            setListening(false);
            setProblem("failed");
        }
    }, [engine, words, stop, choice]);

    return {
        available: !!engine,
        engine,
        listening,
        level,
        problem,
        detail,
        start,
        stop,
        cancel,
        clearProblem: () => setProblem(null),
    };
}
