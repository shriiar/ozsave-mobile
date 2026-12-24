// src/modules/spending/BillNudge.tsx
// "Add it as a bill?" for a cost logged about once a month at about the same price (Spotify $12.99 on the
// 3rd). Added as a bill, it's planned for on its own day and its past costs stop counting as everyday
// spending. Opens Add Bill filled in; the person checks it and saves.
//   card: one box on the Dashboard card ("Spotify looks like a monthly bill")
//   row:  one row in the pattern page's "Looks like a bill" list
import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@/src/components/Icon";
import { typography } from "../../theme/typography";
import AddBillingModal from "../billing/AddBillingModal";
import { shortDate } from "../goals/format";
import { billPresetFor, type LooksMonthly } from "./api";

type Colors = { text: string; muted: string; accent: string; accentSoft: string; inset?: string };

const price = (n: number) => `$${n.toLocaleString("en-AU", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

export function BillNudge({ item, variant, T }: { item: LooksMonthly; variant: "card" | "row"; T: Colors }) {
    const [open, setOpen] = useState(false);
    const modal = <AddBillingModal open={open} onClose={() => setOpen(false)} preset={open ? billPresetFor(item) : null} />;

    if (variant === "card") {
        return (
            <View style={[s.box, { backgroundColor: T.inset }]}>
                <Text style={[typography.subheadlineEmphasized, { color: T.text }]} numberOfLines={1}>
                    {item.name} looks like a monthly bill
                </Text>
                <Text style={[typography.footnote, { color: T.muted, marginTop: 2 }]}>
                    About {price(item.amount)} every month. As a bill, it's planned for and kept out of your everyday spending.
                </Text>
                <Pressable onPress={() => setOpen(true)} style={({ pressed }) => [s.button, { backgroundColor: T.accentSoft, opacity: pressed ? 0.6 : 1 }]} accessibilityRole="button">
                    <Text style={[typography.footnoteEmphasized, { color: T.accent }]}>Add it as a bill</Text>
                </Pressable>
                {modal}
            </View>
        );
    }

    return (
        <View style={s.row}>
            <View style={[s.icon, { backgroundColor: T.accentSoft }]}>
                <Ionicons name="repeat" size={16} color={T.accent} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[typography.body, { color: T.text }]} numberOfLines={1}>
                    {item.name}
                </Text>
                <Text style={[typography.footnote, { color: T.muted }]} numberOfLines={1}>
                    About {price(item.amount)} a month · last {shortDate(item.lastDate)}
                </Text>
            </View>
            <Pressable
                onPress={() => setOpen(true)}
                style={({ pressed }) => [s.button, s.rowButton, { backgroundColor: T.accentSoft, opacity: pressed ? 0.6 : 1 }]}
                accessibilityRole="button"
                accessibilityLabel={`Add ${item.name} as a bill`}
            >
                <Text style={[typography.footnoteEmphasized, { color: T.accent }]}>Add as bill</Text>
            </Pressable>
            {modal}
        </View>
    );
}

const s = StyleSheet.create({
    box: { borderRadius: 12, padding: 12, marginBottom: 12 },
    button: { alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14, marginTop: 10 },
    rowButton: { marginTop: 0, alignSelf: "center" },
    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
    icon: { width: 30, height: 30, borderRadius: 8, alignItems: "center", justifyContent: "center" },
});
