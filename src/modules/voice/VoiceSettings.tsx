// Profile's Voice card: which speech engine the mic uses, and the words voice has learned from your fixes
// (with a way to forget them). Everything here stays on this phone.
import React from "react";
import { Alert, Platform, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SectionHeader, Separator, type Tokens } from "../cost/AddCostModal";
import { profileStyles } from "../profile/ProfileUI";
import { typography } from "../../theme/typography";
import { canChooseVoiceEngine } from "./useListen";
import { forgetLearned, setVoiceEngine, useVoiceStore } from "./voiceStore";

export function VoiceSettings({ userId, T }: { userId: string | null; T: Tokens }) {
  const store = useVoiceStore(userId);
  if (Platform.OS !== "ios") return null;
  const count = store.learned.length;
  const trained = store.engine === "trained";

  function forget() {
    Alert.alert(
      "Forget learned words?",
      `Voice will stop fixing the ${count === 1 ? "word" : `${count} words`} it learned from you. You can’t undo this.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Forget", style: "destructive", onPress: () => forgetLearned() },
      ]
    );
  }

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
              <Text style={[typography.body, { color: T.text, flex: 1 }]}>Learn my words</Text>
              <Switch
                value={trained}
                onValueChange={(on) => setVoiceEngine(on ? "trained" : "standard")}
                accessibilityLabel="Learn my words"
              />
            </View>
            <Separator T={T} inset={58} />
          </>
        ) : null}
        <View style={styles.row}>
          <View style={[styles.iconSquare, { backgroundColor: "#8E8E93" }]}>
            <Ionicons name="sparkles" size={15} color="#FFFFFF" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[typography.body, { color: T.text }]}>Learned from your fixes</Text>
            <Text style={[typography.footnote, { color: T.muted }]}>
              {count ? (count === 1 ? "1 word" : `${count} words`) : "Nothing yet"}
            </Text>
          </View>
          {count ? (
            <Pressable onPress={forget} hitSlop={8} accessibilityRole="button" accessibilityLabel="Forget learned words">
              <Text style={[typography.body, { color: T.danger }]}>Forget</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      <Text style={[typography.footnote, { color: T.muted }, profileStyles.footnote]}>
        {canChooseVoiceEngine
          ? trained
            ? "The mic learns your housemates’ names and the things you buy. If everyday words come out worse, turn this off."
            : "Turn on if the mic mishears names. Off uses Apple’s newest speech model, best with everyday words."
          : "When you fix a word the mic got wrong, it remembers for next time."}
        {" "}All of this stays on your phone.
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10, minHeight: 50 },
  iconSquare: { width: 30, height: 30, borderRadius: 7, alignItems: "center", justifyContent: "center" },
});
