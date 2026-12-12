// app/receipt-scan.tsx
// DEBUG screen (step 1 of receipt scanning): photo -> on-device OCR -> raw lines.
// Used to collect real OCR samples before building the parser and backend.
// Reached from the scan icon on the Costs screen. Remove once the real flow exists.
import React, { useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme } from "../src/context/ThemeContext";
import { readReceiptText, isOcrSupported } from "../src/lib/ocr";
import { accentColor } from "@/src/theme/accent";

type Source = "camera" | "library";

export default function ReceiptScanDebugScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const fg = isDark ? "rgba(255,255,255,0.92)" : "#0F172A";
  const muted = isDark ? "rgba(148,163,184,0.95)" : "#64748B";
  const card = isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)";

  const [imageUri, setImageUri] = useState<string | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ms, setMs] = useState<number | null>(null);

  async function pick(source: Source) {
    setError(null);
    try {
      const perm =
        source === "camera"
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setError(`Permission to use the ${source === "camera" ? "camera" : "photo library"} was denied.`);
        return;
      }

      const opts: ImagePicker.ImagePickerOptions = {
        mediaTypes: ["images"],
        allowsEditing: false, // full photo: the iOS cropper is square-only, which shrinks long receipts
        quality: 1,
      };
      const result =
        source === "camera"
          ? await ImagePicker.launchCameraAsync(opts)
          : await ImagePicker.launchImageLibraryAsync(opts);
      if (result.canceled || !result.assets?.length) return;

      const uri = result.assets[0].uri;
      setImageUri(uri);
      setLines([]);
      setBusy(true);
      const started = Date.now();
      const text = await readReceiptText(uri);
      setMs(Date.now() - started);
      setLines(text);
      // Logged so samples can be copied from the Metro logs into test fixtures.
      console.log("[receipt-ocr]", JSON.stringify({ lines: text }));
    } catch (e: any) {
      setError(e?.message ?? "Something went wrong reading the receipt.");
    } finally {
      setBusy(false);
    }
  }

  function shareJson() {
    Share.share({ message: JSON.stringify({ lines }, null, 2) });
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8, backgroundColor: isDark ? "#0a0a0a" : "#fff" }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={[styles.link, { color: accentColor(isDark) }]}>Back</Text>
        </Pressable>
        <Text style={[styles.title, { color: fg }]}>Scan receipt (debug)</Text>
        <View style={{ width: 40 }} />
      </View>

      {!isOcrSupported ? (
        <Text style={[styles.error]}>Text recognition isn't supported on this device.</Text>
      ) : null}

      <View style={styles.row}>
        <Pressable style={[styles.btn, { backgroundColor: accentColor(isDark) }]} onPress={() => pick("camera")} disabled={busy}>
          <Text style={styles.btnText}>Take photo</Text>
        </Pressable>
        <Pressable style={[styles.btn, { backgroundColor: card }]} onPress={() => pick("library")} disabled={busy}>
          <Text style={[styles.btnText, { color: fg }]}>Choose photo</Text>
        </Pressable>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        {imageUri ? <Image source={{ uri: imageUri }} style={styles.preview} resizeMode="contain" /> : null}

        {busy ? <ActivityIndicator style={{ marginTop: 16 }} /> : null}

        {lines.length ? (
          <>
            <View style={[styles.row, { justifyContent: "space-between", marginTop: 12 }]}>
              <Text style={{ color: muted }}>
                {lines.length} lines{ms !== null ? ` · ${ms} ms` : ""}
              </Text>
              <Pressable onPress={shareJson} hitSlop={8}>
                <Text style={[styles.link, { color: accentColor(isDark) }]}>Share JSON</Text>
              </Pressable>
            </View>
            <View style={[styles.lines, { backgroundColor: card }]}>
              {lines.map((line, i) => (
                <Text key={i} style={[styles.line, { color: fg }]}>
                  <Text style={{ color: muted }}>{String(i + 1).padStart(2, " ")}  </Text>
                  {line}
                </Text>
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 16 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 16 },
  title: { fontSize: 17, fontWeight: "600" },
  link: { fontSize: 16, fontWeight: "500" },
  row: { flexDirection: "row", gap: 10, alignItems: "center" },
  btn: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: "center" },
  btnText: { color: "#fff", fontSize: 15, fontWeight: "600" },
  error: { color: "#FF3B30", marginTop: 12 },
  preview: { width: "100%", height: 260, marginTop: 16, borderRadius: 12 },
  lines: { marginTop: 8, borderRadius: 12, padding: 12 },
  line: { fontFamily: "Menlo", fontSize: 13, lineHeight: 20 },
});
