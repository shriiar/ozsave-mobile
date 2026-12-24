// Profile's Voice card: which speech engine the mic uses, the way into Your words (YourWords.tsx), where
// you teach it words and see what it knows, and into Siri (siri/SiriHelp.tsx): setting up “Hey Siri, add a cost”.
// Everything here stays on this phone.
import React from "react";
import { Platform, StyleSheet, Switch, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@/src/components/Icon";
import { SectionHeader, Separator, type Tokens } from "../cost/AddCostModal";
import { NavRow, profileStyles } from "../profile/ProfileUI";
import { typography } from "../../theme/typography";
import { canChooseVoiceEngine } from "./useListen";
import { knownWords } from "./learned";
import { setVoiceEngine, useVoiceStore } from "./voiceStore";

export function VoiceSettings({ userId, T }: { userId: string | null; T: Tokens }) {
  const store = useVoiceStore(userId);
  if (Platform.OS !== "ios") return null;
  const count = knownWords(store.learned).length;
  const trained = store.engine === "trained";

  return (
    <>
      <SectionHeader title="VOICE" T={T} />
      <View style={[profileStyles.card, { backgroundColor: T.card }]}>
        {canChooseVoiceEngine ? (
          <>
            <View style={styles.row}>
              <View style={[styles.iconSquare, { backgroundColor: T.accent }]}>
                <Ionicons name="mic" size={15} color="#FFFFFF" />
              </View>
              <Text style={[typography.body, { color: T.text, flex: 1 }]}>Listen for my words</Text>
              <Switch
                value={trained}
                onValueChange={(on) => setVoiceEngine(on ? "trained" : "standard")}
                accessibilityLabel="Listen for my words"
              />
            </View>
            <Separator T={T} inset={58} />
          </>
        ) : null}
        <NavRow
          icon="sparkles"
          tint="#8E8E93"
          label="Your words"
          detail={count ? (count === 1 ? "1 word it knows" : `${count} words it knows`) : "Teach it names and shops it gets wrong"}
          onPress={() => router.push("/profile/words" as any)}
          T={T}
        />
        <Separator T={T} inset={58} />
        <NavRow
          icon="chatbubble-ellipses"
          tint="#5856D6"
          label="Siri"
          detail="Set up “Hey Siri, add a cost”"
          onPress={() => router.push("/profile/siri" as any)}
          T={T}
        />
      </View>
      <Text style={[typography.footnote, { color: T.muted }, profileStyles.footnote]}>
        {canChooseVoiceEngine
          ? trained
            ? "The mic listens out for your housemates’ names, the things you buy and your words. If everyday words come out worse, turn this off."
            : "Turn on if the mic mishears names. Off uses Apple’s newest speech model, best with everyday words."
          : "Teach the mic a word, or just fix one while adding a cost, and it remembers."}
        {" "}All of this stays on your phone.
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10, minHeight: 50 },
  iconSquare: { width: 30, height: 30, borderRadius: 7, alignItems: "center", justifyContent: "center" },
});
