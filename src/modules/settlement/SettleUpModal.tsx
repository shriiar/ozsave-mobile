// src/modules/settlement/SettleUpModal.tsx
// A small sheet for telling a housemate you paid them back. It sends them a request: your
// balance only changes once they accept it. Prefilled with the full amount owed; you can pay
// less, never more (the server checks too). Opened on a request you already sent, it lets you
// change the amount and send it again, or cancel it.
import React, { useEffect, useMemo, useState } from "react";
import { KeyboardDoneBar } from "@/src/components/KeyboardDoneBar";
import { tapSuccess } from "@/src/lib/haptics";
import { Modal, Pressable, StyleSheet, Text, TextInput, View, ActivityIndicator, Platform, KeyboardAvoidingView } from "react-native";
import { Ionicons } from "@/src/components/Icon";
import Toast from "react-native-toast-message";
import { useTheme } from "../../context/ThemeContext";
import { useTokens } from "../cost/AddCostModal";
import { typography } from "../../theme/typography";
import { useAddSettlement, useDeleteSettlement, useEditSettlement } from "./hooks";

/** Its own name, so another sheet closing never takes this one's Done button away */
const DONE_BAR = "done-bar-SettleUpModal";

type Props = {
  open: boolean;
  onClose: () => void;
  /** The housemate you're paying back. */
  payTo: { userId: string; name: string } | null;
  /** How much you currently owe them, in dollars. */
  owed: number;
  /** A request you already sent them that's still open (waiting or rejected). */
  request?: { id: string; amount: number; status: "pending" | "rejected" } | null;
};

const money = (n: number) => `$${(Number.isFinite(n) ? n : 0).toFixed(2)}`;

function initials(name: string) {
  return (
    name.trim().split(/\s+/g).filter(Boolean).map((p) => p[0]).slice(0, 2).join("").toUpperCase() || "?"
  );
}

export function SettleUpModal({ open, onClose, payTo, owed, request }: Props) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const T = useTokens(isDark);
  const add = useAddSettlement();
  const edit = useEditSettlement();
  const cancel = useDeleteSettlement();
  const first = payTo?.name.trim().split(/\s+/)[0] || "them";

  const [amount, setAmount] = useState<string>("");
  const [note, setNote] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  // Start each open prefilled with the full amount owed
  useEffect(() => {
    if (open) {
      const start = request ? request.amount : owed;
      setAmount(start > 0 ? start.toFixed(2) : "");
      setNote("");
      setError(null);
    }
  }, [open, owed, request]);

  const parsed = useMemo(() => {
    const n = Number(amount.replace(/[^0-9.]/g, ""));
    return Number.isFinite(n) ? n : NaN;
  }, [amount]);

  const busy = add.isPending || edit.isPending || cancel.isPending;

  function validate(): number | null {
    if (!payTo) return null;
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError("Enter an amount greater than $0.");
      return null;
    }
    // round to cents, then compare so 10.001 doesn't trip the cap
    const cents = Math.round(parsed * 100);
    const maxCents = Math.round(owed * 100);
    if (cents > maxCents) {
      setError(`You only owe ${money(owed)}. Enter that or less.`);
      return null;
    }
    return cents / 100;
  }

  async function submit() {
    if (busy || !payTo) return;
    const amt = validate();
    if (amt == null) return;
    try {
      if (request) {
        await edit.mutateAsync({ id: request.id, payload: { amount: amt, notes: note.trim() || undefined } });
      } else {
        await add.mutateAsync({ payTo: payTo.userId, amount: amt, notes: note.trim() || undefined });
      }
      tapSuccess();
      Toast.show({
        type: "success",
        text1: request ? `Sent to ${first} again` : `Sent to ${first}`,
        text2: `Your balance changes once ${first} confirms ${money(amt)}.`,
        position: "top",
        visibilityTime: 3500,
        onPress: () => Toast.hide(),
      });
      onClose();
    } catch (e: any) {
      setError(e?.message || "Couldn't send that payment. Try again.");
    }
  }

  async function cancelRequest() {
    if (busy || !request) return;
    try {
      await cancel.mutateAsync(request.id);
      Toast.show({ type: "success", text1: "Payment cancelled", text2: "Nothing changed in your balance.", position: "top", visibilityTime: 3000, onPress: () => Toast.hide() });
      onClose();
    } catch (e: any) {
      setError(e?.message || "Couldn't cancel that payment. Try again.");
    }
  }

  const title = !request ? "Settle up" : request.status === "rejected" ? "Send again" : "Change payment";
  const status = !request
    ? null
    : request.status === "rejected"
      ? `${first} didn't confirm your ${money(request.amount)} payment. Change it and send it again, or cancel it.`
      : `Waiting for ${first} to confirm ${money(request.amount)}.`;

  const canSubmit = !busy && Number.isFinite(parsed) && parsed > 0;

  return (
    <Modal transparent visible={open} animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <Pressable style={styles.backdrop} onPress={busy ? undefined : onClose}>
          <Pressable style={[styles.sheet, { backgroundColor: T.card }]} onPress={() => {}}>
            {/* Header */}
            <View style={styles.header}>
              <Text style={[typography.headline, { color: T.text }]}>{title}</Text>
              <Pressable onPress={onClose} disabled={busy} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
                <Ionicons name="close" size={22} color={T.muted} />
              </Pressable>
            </View>

            {payTo ? (
              <>
                {/* Who you're paying */}
                <View style={styles.payRow}>
                  <View style={[styles.avatar, { backgroundColor: T.chip }]}>
                    <Text style={[typography.footnoteEmphasized, { color: T.muted }]}>{initials(payTo.name)}</Text>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[typography.body, { color: T.text }]} numberOfLines={1}>
                      Paying {payTo.name}
                    </Text>
                    <Text style={[typography.footnote, { color: T.muted }]}>You owe {money(owed)}</Text>
                  </View>
                </View>

                {status ? (
                  <View style={[styles.statusBox, { backgroundColor: T.chip }]}>
                    <Ionicons
                      name={request?.status === "rejected" ? "close-circle" : "time-outline"}
                      size={16}
                      color={request?.status === "rejected" ? T.danger : T.muted}
                    />
                    <Text style={[typography.footnote, { color: T.text, flex: 1 }]}>{status}</Text>
                  </View>
                ) : null}

                {/* Amount */}
                <View style={[styles.amountBox, { backgroundColor: T.chip }]}>
                  <Text style={[styles.currency, { color: T.muted }]}>$</Text>
                  <TextInput
                    value={amount}
                    onChangeText={(t) => {
                      setAmount(t);
                      if (error) setError(null);
                    }}
                    keyboardType="decimal-pad"
                    inputAccessoryViewID={DONE_BAR}
                    placeholder="0.00"
                    placeholderTextColor={T.placeholder}
                    editable={!busy}
                    style={[styles.amountInput, { color: T.text }]}
                    autoFocus
                    returnKeyType="done"
                    onSubmitEditing={submit}
                  />
                  {owed > 0 && Math.round(parsed * 100) !== Math.round(owed * 100) ? (
                    <Pressable onPress={() => setAmount(owed.toFixed(2))} disabled={busy} hitSlop={8}>
                      <Text style={[typography.footnoteEmphasized, { color: T.accent }]}>All</Text>
                    </Pressable>
                  ) : null}
                </View>

                {/* Note */}
                <TextInput
                  value={note}
                  onChangeText={setNote}
                  placeholder="Add a note (optional)"
                  placeholderTextColor={T.placeholder}
                  editable={!busy}
                  style={[styles.note, { backgroundColor: T.chip, color: T.text }]}
                  maxLength={100}
                />

                {error ? (
                  <View style={styles.errorRow}>
                    <Ionicons name="alert-circle" size={15} color={T.danger} />
                    <Text style={[typography.footnote, { color: T.danger, flex: 1 }]}>{error}</Text>
                  </View>
                ) : null}

                {/* Submit */}
                <Pressable
                  onPress={submit}
                  disabled={!canSubmit}
                  style={({ pressed }) => [
                    styles.button,
                    { backgroundColor: T.accent, opacity: !canSubmit ? 0.5 : pressed ? 0.85 : 1 },
                  ]}
                >
                  {busy ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={[typography.bodyEmphasized, { color: "#fff" }]}>
                      {!request ? "I paid" : request.status === "rejected" ? "Send again" : "Update"} {Number.isFinite(parsed) && parsed > 0 ? money(parsed) : ""}
                    </Text>
                  )}
                </Pressable>

                {request ? (
                  <Pressable onPress={cancelRequest} disabled={busy} hitSlop={8} style={styles.cancelBtn}>
                    <Text style={[typography.body, { color: T.danger }]}>Cancel payment</Text>
                  </Pressable>
                ) : (
                  <Text style={[typography.footnote, { color: T.muted, textAlign: "center" }]}>
                    {first} gets a notification to confirm it. Your balance changes once they do.
                  </Text>
                )}
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
        <KeyboardDoneBar id={DONE_BAR} />
    </Modal>
  );
}

const AVATAR = 40;

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", padding: 20 },
  sheet: { borderRadius: 20, padding: 18, gap: 14 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  payRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: { width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, alignItems: "center", justifyContent: "center" },
  amountBox: { flexDirection: "row", alignItems: "center", borderRadius: 14, paddingHorizontal: 14, gap: 4 },
  currency: { fontSize: 28, fontWeight: "600" },
  amountInput: { flex: 1, fontSize: 32, fontWeight: "700", paddingVertical: 14, fontVariant: ["tabular-nums"] },
  note: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15 },
  errorRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  button: { height: 52, borderRadius: 14, alignItems: "center", justifyContent: "center", marginTop: 2 },
  statusBox: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  cancelBtn: { alignItems: "center", paddingVertical: 4 },
});
