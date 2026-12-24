// src/modules/dashboard/components/CreateHouseModal.tsx
// "Create a house" sheet, in the same grouped style as Add cost / Add income:
// close on the left, title in the middle, orange Create on the right, one card for the name.
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@/src/components/Icon";
import { GlassView } from "../../../components/Glass";
import { useMutation } from "@tanstack/react-query";

import { HouseApi } from "../../house/api";
import { useAuth } from "../../../context/AuthContext";
import { useTheme } from "../../../context/ThemeContext";
import { typography } from "../../../theme/typography";
import { FieldError, SectionHeader, costFormStyles as styles, useTokens } from "../../cost/AddCostModal";

type Props = {
  open: boolean;
  onClose: () => void;
};

// same limits as the server
const NAME_MIN = 3;
const NAME_MAX = 20;

function nameProblem(name: string) {
  const n = name.trim();
  if (!n) return "Enter a name for your house.";
  if (n.length < NAME_MIN) return `Use at least ${NAME_MIN} letters.`;
  return undefined;
}

export default function CreateHouseModal({ open, onClose }: Props) {
  const [name, setName] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState("");

  const { refreshUser } = useAuth();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const T = useTokens(isDark);

  const createHouse = useMutation({
    mutationFn: async (payload: { name: string }) => HouseApi.create(payload.name),
    onSuccess: async () => {
      await refreshUser();
      onClose();
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || err?.message;
      setError(Array.isArray(msg) ? msg.join("\n") : msg || "Something went wrong. Try again.");
    },
  });

  const busy = createHouse.isPending;
  const problem = showErrors ? nameProblem(name) : undefined;

  useEffect(() => {
    if (!open) return;
    setName("");
    setShowErrors(false);
    setError("");
  }, [open]);

  const handleClose = () => {
    if (busy) return;
    onClose();
  };

  const handleCreate = () => {
    if (busy) return;
    setError("");
    if (nameProblem(name)) return setShowErrors(true);
    createHouse.mutate({ name: name.trim() });
  };

  return (
    <Modal
      visible={open}
      animationType="slide"
      presentationStyle="pageSheet"
      allowSwipeDismissal={!busy}
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <View style={[styles.modal, { backgroundColor: T.page }]}>
          {/* Header */}
          <View style={styles.header}>
            <Pressable onPress={handleClose} disabled={busy} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
              <GlassView isInteractive={!busy} colorScheme={isDark ? "dark" : "light"} style={styles.closeBtn}>
                <Ionicons name="close" size={18} color={T.text} />
              </GlassView>
            </Pressable>

            <Text style={[typography.headline, { color: T.text }]}>New house</Text>

            <Pressable onPress={handleCreate} disabled={busy} style={({ pressed }) => [{ opacity: pressed ? 0.9 : 1 }]} accessibilityRole="button">
              <GlassView isInteractive={!busy} tintColor={T.accent} colorScheme={isDark ? "dark" : "light"} style={styles.saveBtn}>
                {busy ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={[typography.subheadlineEmphasized, { color: "#fff" }]}>Create</Text>
                )}
              </GlassView>
            </Pressable>
          </View>

          <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <SectionHeader title="HOUSE NAME" T={T} />
            <View style={[styles.card, { backgroundColor: T.card }, problem ? { borderWidth: 1, borderColor: T.dangerSoft } : null]}>
              <TextInput
                value={name}
                onChangeText={(v) => {
                  setName(v);
                  if (error) setError("");
                }}
                placeholder="Name, like Tarneit House"
                placeholderTextColor={problem ? T.danger : T.placeholder}
                maxLength={NAME_MAX}
                editable={!busy}
                autoFocus
                autoCapitalize="words"
                returnKeyType="done"
                onSubmitEditing={handleCreate}
                style={[styles.nameInput, { color: T.text, paddingHorizontal: 16, paddingVertical: 14 }]}
              />
              <FieldError message={problem} T={T} style={{ paddingTop: 0, paddingHorizontal: 16, paddingBottom: 12 }} />
            </View>
            <Text style={[typography.footnote, { color: T.muted, paddingHorizontal: 16 }]}>
              You'll be the house admin. Once it's made, you'll get a house code to share so others can ask to join.
            </Text>

            {error ? (
              <View style={[styles.card, styles.errorCard, { backgroundColor: T.card, borderColor: T.danger }]}>
                <Text style={[typography.subheadlineEmphasized, { color: T.danger }]}>Can't create the house</Text>
                <Text style={[typography.footnote, { color: T.danger, marginTop: 4 }]}>{error}</Text>
              </View>
            ) : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
