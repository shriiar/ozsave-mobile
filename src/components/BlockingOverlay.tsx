// src/components/BlockingOverlay.tsx
// Freezes the whole app while an account-level action runs (log out, delete account, leave or delete
// the house): a dimmed layer over everything, tabs included, with a spinner and what's happening.
// Nothing can be tapped until it's done, so you can't, say, log out halfway through deleting your account.
//
//   const blocking = useBlocking();
//   await blocking.run("Logging out…", async () => { ... });
//
// The layer closes before run() returns or throws. Show error alerts after that (closeThenAlert),
// never while it's still up: iOS would take the alert away with it.
import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Modal, StyleSheet, Text, View } from "react-native";

import { useTheme } from "../context/ThemeContext";
import { typography } from "../theme/typography";

type Blocking = {
    /** Runs `fn` with the app frozen and `text` showing; the layer is gone again when this settles */
    run: <T>(text: string, fn: () => Promise<T>) => Promise<T>;
    /** Shows an alert once the layer has finished closing */
    closeThenAlert: (title: string, message?: string) => void;
};

const BlockingContext = createContext<Blocking | null>(null);

// The layer's fade out; an alert shown sooner can be dismissed along with it
const CLOSE_MS = 350;

export function BlockingProvider({ children }: { children: React.ReactNode }) {
    const [text, setText] = useState<string | null>(null);
    const running = useRef(false);
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";

    const run = useCallback(async <T,>(label: string, fn: () => Promise<T>) => {
        if (running.current) throw new Error("Something is already in progress.");
        running.current = true;
        setText(label);
        try {
            return await fn();
        } finally {
            setText(null);
            await new Promise((r) => setTimeout(r, CLOSE_MS));
            running.current = false;
        }
    }, []);

    const closeThenAlert = useCallback((title: string, message?: string) => {
        setTimeout(() => Alert.alert(title, message), running.current ? CLOSE_MS : 0);
    }, []);

    const value = useMemo(() => ({ run, closeThenAlert }), [run, closeThenAlert]);

    return (
        <BlockingContext.Provider value={value}>
            {children}
            <Modal visible={text !== null} transparent animationType="fade" statusBarTranslucent onRequestClose={() => {}}>
                <View style={[s.backdrop, { backgroundColor: isDark ? "rgba(0,0,0,0.55)" : "rgba(0,0,0,0.25)" }]} accessibilityViewIsModal>
                    <View style={[s.card, { backgroundColor: isDark ? "#1C1C1E" : "#FFFFFF" }]} accessible accessibilityRole="progressbar" accessibilityLabel={text ?? ""}>
                        <ActivityIndicator size="large" color={isDark ? "#FFFFFF" : "#3C3C43"} />
                        <Text style={[typography.subheadlineEmphasized, { color: isDark ? "#FFFFFF" : "#111111", textAlign: "center" }]}>{text}</Text>
                    </View>
                </View>
            </Modal>
        </BlockingContext.Provider>
    );
}

export function useBlocking() {
    const ctx = useContext(BlockingContext);
    if (!ctx) throw new Error("useBlocking needs BlockingProvider");
    return ctx;
}

const s = StyleSheet.create({
    backdrop: { flex: 1, alignItems: "center", justifyContent: "center" },
    card: { minWidth: 180, maxWidth: 260, borderRadius: 18, paddingVertical: 24, paddingHorizontal: 22, alignItems: "center", gap: 14 },
});
