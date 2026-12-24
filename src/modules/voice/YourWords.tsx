// Profile > Your words: teach the mic a word it gets wrong (say it in three short sentences), and see or forget
// the words it knows. Words fixed while adding a cost show up here too. Everything stays on this phone.
import React, { useMemo, useRef, useState } from "react";
import { Alert, Keyboard, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, { FadeIn, SlideInDown } from "react-native-reanimated";
import { Ionicons } from "@/src/components/Icon";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { LevelBars, SectionHeader, Separator, useTokens, type Tokens } from "../cost/AddCostModal";
import { DangerRow, SubpageHeader, profileStyles, useHouseInfo } from "../profile/ProfileUI";
import { useCostNames } from "../spending/api";
import { knownWords, learnedWords } from "./learned";
import { readTake, teachLines, type Take, type TeachLine, type WordKind } from "./teach";
import { canChooseVoiceEngine, useListen } from "./useListen";
import { forgetLearned, removeWord, teachWord, useVoiceStore } from "./voiceStore";

const firstName = (name?: string) => (name ?? "").trim().split(/\s+/)[0] ?? "";
/** “prior”, “pre a” or “briar” */
const quoted = (words: string[]) =>
  words
    .map((w) => `“${w}”`)
    .join(", ")
    .replace(/, (?=[^,]*$)/, " or ");

export default function YourWords() {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const T = useTokens(isDark);
  const insets = useSafeAreaInsets();
  const { me, members } = useHouseInfo();
  const store = useVoiceStore(me ?? null);
  const known = useMemo(() => knownWords(store.learned), [store.learned]);
  const costNames = useCostNames(true);

  const [word, setWord] = useState("");
  const [kind, setKind] = useState<WordKind>("person");
  const [teaching, setTeaching] = useState<{ word: string; kind: WordKind } | null>(null);

  const housemates = useMemo(
    () => [...new Set(members.filter((m) => String(m._id) !== String(me)).map((m) => firstName(m.name)).filter(Boolean))],
    [members, me]
  );
  /** Housemates it hasn't been taught yet, to fill the box with one tap */
  const toTeach = housemates.filter((n) => !known.some((k) => k.word.toLowerCase() === n.toLowerCase()));
  const usual = useMemo(() => (costNames.data ?? []).map((c) => c.name), [costNames.data]);
  const ready = word.replace(/[^\p{L}]/gu, "").length >= 2;

  function start(w: string, k: WordKind) {
    Keyboard.dismiss();
    setTeaching({ word: w.trim().replace(/\s+/g, " "), kind: k });
  }
  function askForget(w: string) {
    Alert.alert(`Forget “${w}”?`, "The mic will stop putting it right. You can teach it again any time.", [
      { text: "Cancel", style: "cancel" },
      { text: "Forget", style: "destructive", onPress: () => removeWord(w) },
    ]);
  }
  function askForgetAll() {
    Alert.alert("Forget all your words?", "The mic will stop putting them right. You can’t undo this.", [
      { text: "Cancel", style: "cancel" },
      { text: "Forget all", style: "destructive", onPress: () => forgetLearned() },
    ]);
  }

  return (
    <View style={{ flex: 1, backgroundColor: T.page }}>
      <SubpageHeader title="Your words" isDark={isDark} />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 96, gap: 8 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <SectionHeader title="TEACH A WORD" T={T} />
        <View style={[profileStyles.card, { backgroundColor: T.card }]}>
          <TextInput
            value={word}
            onChangeText={setWord}
            placeholder="A name, shop or item it gets wrong"
            placeholderTextColor={T.placeholder}
            autoCapitalize="words"
            autoCorrect={false}
            spellCheck={false}
            maxLength={30}
            returnKeyType="done"
            style={[typography.body, styles.input, { color: T.text }]}
            accessibilityLabel="Word to teach"
          />
          {toTeach.length ? (
            <View style={styles.names}>
              {toTeach.slice(0, 6).map((n) => (
                <Chip key={n} label={n} icon="person-outline" onPress={() => { setWord(n); setKind("person"); }} T={T} />
              ))}
            </View>
          ) : null}
          <Separator T={T} />
          <View style={styles.kinds}>
            <Chip label="Person" selected={kind === "person"} onPress={() => setKind("person")} T={T} />
            <Chip label="Shop or item" selected={kind === "thing"} onPress={() => setKind("thing")} T={T} />
          </View>
          <Separator T={T} />
          <Pressable
            disabled={!ready}
            onPress={() => start(word, kind)}
            style={({ pressed }) => [styles.start, { opacity: ready ? 1 : 0.4 }, pressed ? { backgroundColor: T.chip } : null]}
            accessibilityRole="button"
            accessibilityState={{ disabled: !ready }}
          >
            <Ionicons name="mic" size={18} color={T.accent} />
            <Text style={[typography.bodyEmphasized, { color: T.accent }]}>Teach it</Text>
          </Pressable>
        </View>
        <Text style={[typography.footnote, { color: T.muted }, styles.note]}>
          You’ll say it in three short sentences. Whatever the mic writes instead, it’ll put right from then on.
        </Text>

        <SectionHeader title="WORDS IT KNOWS" T={T} />
        <View style={[profileStyles.card, { backgroundColor: T.card }]}>
          {known.length ? (
            known.map((k, i) => (
              <View key={k.word.toLowerCase()}>
                {i ? <Separator T={T} /> : null}
                <View style={styles.row}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[typography.body, { color: T.text }]} numberOfLines={1}>
                      {k.word}
                    </Text>
                    <Text style={[typography.footnote, { color: T.muted, marginTop: 1 }]} numberOfLines={2}>
                      {k.heard.length ? `Instead of ${quoted(k.heard)}` : "Listens out for it"}
                    </Text>
                  </View>
                  <Pressable onPress={() => askForget(k.word)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Forget ${k.word}`}>
                    <Ionicons name="trash-outline" size={19} color={T.danger} />
                  </Pressable>
                </View>
              </View>
            ))
          ) : (
            <Text style={[typography.subheadline, { color: T.muted, padding: 16 }]}>None yet.</Text>
          )}
        </View>
        <Text style={[typography.footnote, { color: T.muted }, styles.note]}>
          Fix a word the mic got wrong while adding a cost and it’s added here too. All of this stays on your phone.
        </Text>

        {known.length > 1 ? (
          <View style={[profileStyles.card, { backgroundColor: T.card, marginTop: 12 }]}>
            <DangerRow label="Forget all words" onPress={askForgetAll} T={T} />
          </View>
        ) : null}
      </ScrollView>

      {teaching ? (
        <TeachPanel
          key={`${teaching.word}-${teaching.kind}`}
          word={teaching.word}
          kind={teaching.kind}
          listenFor={[...housemates, teaching.word, ...learnedWords(store.learned), ...usual]}
          // A shop or item you've saved under the wrong spelling ("Kohls") should still be put right
          taken={[...housemates, ...known.map((k) => k.word), ...(teaching.kind === "person" ? usual : [])]}
          trained={store.engine === "trained"}
          onSaved={() => setWord("")}
          onClose={() => setTeaching(null)}
          T={T}
        />
      ) : null}
    </View>
  );
}

function Chip({ label, icon, selected = false, onPress, T }: { label: string; icon?: keyof typeof Ionicons.glyphMap; selected?: boolean; onPress: () => void; T: Tokens }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={({ pressed }) => [styles.chip, { backgroundColor: selected ? T.accentSoft : T.chip, opacity: pressed ? 0.7 : 1 }]}
    >
      {icon ? <Ionicons name={icon} size={13} color={T.muted} /> : null}
      <Text style={[typography.subheadlineEmphasized, { color: selected ? T.accent : T.text }]}>{label}</Text>
    </Pressable>
  );
}

/** The three sentences, one at a time: say it, tap Done, see what the mic wrote, next. Saved after the last. */
function TeachPanel({
  word,
  kind,
  listenFor,
  taken,
  trained,
  onSaved,
  onClose,
  T,
}: {
  word: string;
  kind: WordKind;
  listenFor: string[];
  taken: string[];
  trained: boolean;
  onSaved: () => void;
  onClose: () => void;
  T: Tokens;
}) {
  const lines = teachLines(kind);
  const [step, setStep] = useState(0);
  /** What came of the sentence just said (null while saying it) */
  const [take, setTake] = useState<Take | null>(null);
  const [finished, setFinished] = useState(false);
  const takes = useRef<Take[]>([]);
  const line: TeachLine = lines[step];
  const last = step === lines.length - 1;

  const voice = useListen({
    words: listenFor,
    choice: trained ? "trained" : "standard",
    onHeard: () => {},
    onDone: (text) => setTake(readTake(word, line, text, taken)),
  });

  function listen() {
    setTake(null);
    voice.start();
  }
  function next(skipped = false) {
    if (take && !skipped) takes.current.push(take);
    if (!last) {
      setStep(step + 1);
      listen();
      return;
    }
    setTake(null);
    setFinished(true);
    if (takes.current.length) {
      teachWord(word, takes.current.flatMap((t) => (t.result === "wrong" ? [t.heard] : [])));
      onSaved();
    }
  }
  function close() {
    voice.cancel();
    onClose();
  }

  const denied = voice.problem === "denied";
  const broken = !voice.available || voice.problem === "failed";
  const wrong = [...new Set(takes.current.flatMap((t) => (t.result === "wrong" ? [t.heard] : [])))];
  const everyday = [...new Set(takes.current.flatMap((t) => (t.result === "everyday" ? [t.heard] : [])))];

  const title = finished
    ? takes.current.length
      ? `“${word}” is saved`
      : "Not saved"
    : voice.listening
      ? "Listening…"
      : `Sentence ${step + 1} of ${lines.length}`;

  let tip: string;
  if (finished) {
    if (!takes.current.length) tip = "I couldn’t hear it clearly this time. Try again somewhere quieter.";
    else {
      const parts = [
        wrong.length
          ? `When I hear ${quoted(wrong)}, I’ll write “${word}”.`
          : everyday.length
            ? ""
            : `I already hear “${word}” right, and I’ll keep listening out for it.`,
        everyday.length
          ? `Sometimes it sounds like ${quoted(everyday)}. I won’t change that, because you may really mean it.${
              canChooseVoiceEngine && !trained ? " Turning on Listen for my words in Profile can help." : ""
            }`
          : "",
      ];
      tip = parts.filter(Boolean).join(" ");
    }
  } else if (denied) tip = "OzSave can’t use the microphone. Turn on Microphone and Speech Recognition for OzSave in Settings.";
  else if (!voice.available) tip = "This phone can’t turn speech into words by itself, so you can’t teach it here.";
  else if (broken) tip = "Voice isn’t working on this phone right now. Try again in a moment.";
  else if (voice.listening) tip = "Say this sentence, then tap Done.";
  else if (take?.result === "right") tip = "I heard it right.";
  else if (take?.result === "wrong") tip = `I heard “${take.heard}”. I’ll write “${word}” instead.`;
  else if (take?.result === "everyday") tip = `I heard “${take.heard}”. I’ll leave that alone, because you may really mean it.`;
  else if (take) tip = "I didn’t catch that. Say the whole sentence again.";
  else tip = "Tap Start, say this sentence, then tap Done.";

  const heardIt = !!take && take.result !== "unclear";
  const main = finished
    ? { label: "Done", onPress: close }
    : !voice.available
      ? { label: "OK", onPress: close }
    : denied
      ? { label: "Open Settings", onPress: () => void Linking.openSettings() }
      : voice.listening
        ? { label: "Done", onPress: voice.stop }
        : heardIt
          ? { label: last ? "Finish" : "Next", onPress: () => next() }
          : { label: take || broken ? "Try again" : "Start", onPress: listen };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <View style={styles.wrap}>
        <Animated.View entering={SlideInDown.duration(280)} style={[styles.panel, { backgroundColor: T.card }]} accessibilityViewIsModal>
          <View style={styles.head}>
            <Text style={[typography.headline, { color: T.text, flex: 1 }]} accessibilityRole="header" accessibilityLiveRegion="polite">
              {title}
            </Text>
            <Text style={[typography.caption1, { color: T.muted }]}>Stays on your phone</Text>
          </View>
          {finished ? null : (
            <Animated.Text key={step} entering={FadeIn.duration(220)} style={[typography.title2, styles.sentence, { color: T.text }]}>
              {line.before}
              <Text style={{ color: T.accent, fontWeight: "700" }}>{word}</Text>
              {line.after}
            </Animated.Text>
          )}
          {finished ? null : (
            <View style={styles.middle}>
              {voice.listening ? (
                <LevelBars level={voice.level} T={T} />
              ) : heardIt ? (
                <Animated.View entering={FadeIn.duration(200)}>
                  <Ionicons name="checkmark-circle" size={34} color={T.accent} />
                </Animated.View>
              ) : null}
            </View>
          )}
          <Text style={[typography.subheadline, { color: take || finished || voice.problem ? T.text : T.muted }]} accessibilityLiveRegion="polite">
            {tip}
            {__DEV__ && voice.problem && voice.detail ? `\n[dev] ${voice.detail}` : ""}
          </Text>
          {take?.result === "unclear" && !voice.listening && !finished && !broken && !denied ? (
            <Pressable onPress={() => next(true)} hitSlop={8} accessibilityRole="button">
              <Text style={[typography.subheadlineEmphasized, { color: T.accent }]}>Skip this sentence</Text>
            </Pressable>
          ) : null}
          <View style={styles.buttons}>
            {finished ? null : (
              <Pressable onPress={close} accessibilityRole="button" style={({ pressed }) => [styles.button, { backgroundColor: T.chip, opacity: pressed ? 0.7 : 1 }]}>
                <Text style={[typography.bodyEmphasized, { color: T.text }]}>Cancel</Text>
              </Pressable>
            )}
            <Pressable onPress={main.onPress} accessibilityRole="button" style={({ pressed }) => [styles.button, { backgroundColor: T.accent, opacity: pressed ? 0.8 : 1 }]}>
              <Text style={[typography.bodyEmphasized, { color: "#FFFFFF" }]}>{main.label}</Text>
            </Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  input: { paddingHorizontal: 16, paddingVertical: 14, lineHeight: undefined },
  names: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 16, paddingBottom: 12 },
  kinds: { flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  chip: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  start: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 50 },
  note: { paddingHorizontal: 16, marginTop: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10, minHeight: 56 },

  // The same panel as Add cost's listening one
  wrap: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.4)" },
  panel: { borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 36, gap: 12 },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  sentence: { fontWeight: "400", marginTop: 4 },
  middle: { height: 44, alignItems: "center", justifyContent: "center" },
  buttons: { flexDirection: "row", gap: 10, marginTop: 4 },
  button: { flex: 1, minHeight: 50, borderRadius: 14, alignItems: "center", justifyContent: "center" },
});
