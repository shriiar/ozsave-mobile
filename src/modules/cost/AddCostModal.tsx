// src/modules/cost/AddCostModal.tsx
import React, { useMemo, useState } from "react";
import {
    Modal,
    View,
    Text,
    Pressable,
    StyleSheet,
    ScrollView,
    TextInput,
    Platform,
    KeyboardAvoidingView,
    ActivityIndicator,
    ActionSheetIOS,
    Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { GlassView } from "expo-glass-effect";
import DateTimePicker, { DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { Picker } from "@react-native-picker/picker";
import { useTheme } from "../../context/ThemeContext";
import { useGlassStyle } from "../../context/GlassStyleContext";
import { useAuth } from "../../context/AuthContext";
import { useAddCost } from "./hooks/useCostApi";
import { typography } from "../../theme/typography";
import type { ParsedReceipt } from "../receipt/api";
import { useReceiptScan, ReceiptScanSource } from "../receipt/useReceiptScan";

type Member = { _id: string; name: string; email: string };

type CostItemForm = {
    name: string;
    amount: string;
    category: string;
    paidBy: string;
    sharedBy: string[];
    date: string; // YYYY-MM-DD
    notes: string;
};

type Props = { open: boolean; onClose: () => void };

const CATEGORY_OPTIONS = [
    { key: "groceries", label: "Groceries" },
    { key: "rent", label: "Rent" },
    { key: "utilities", label: "Utilities" },
    { key: "transport", label: "Public Transport" },
    { key: "private_transport", label: "Private Transport" },
    { key: "eating_out", label: "Eating out" },
    { key: "shopping", label: "Shopping" },
    { key: "health", label: "Health" },
    { key: "entertainment", label: "Entertainment" },
    { key: "education", label: "Education" },
    { key: "subscriptions", label: "Subscriptions" },
    { key: "personal_care", label: "Personal Care" },
    { key: "insurance", label: "Insurance" },
    { key: "travel", label: "Travel/Holidays" },
    { key: "other", label: "Other" },
];

function ymdToday() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
}

function initials(name?: string) {
    const s = (name ?? "").trim();
    if (!s) return "?";
    const parts = s.split(/\s+/).slice(0, 2);
    return parts.map((p) => p[0]?.toUpperCase()).join("");
}

function ymdFromDate(d: Date) {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
}

function dateFromYmd(ymd: string) {
    const [y, m, d] = ymd.split("-").map((x) => Number(x));
    if (!y || !m || !d) return new Date();
    return new Date(y, m - 1, d);
}

/**
 * Compact dropdown, consistent on iOS/Android.
 */
function CategorySelect({
    value,
    onChange,
    disabled,
    isDark,
    borderColor,
    bgColor,
    textColor,
}: {
    value: string;
    onChange: (v: string) => void;
    disabled: boolean;
    isDark: boolean;
    borderColor: string;
    bgColor: string;
    textColor: string;
    mutedColor: string;
}) {
    return (
        <View style={[styles.pickerWrap, { borderColor, backgroundColor: bgColor }]}>
            <Picker
                enabled={!disabled}
                selectedValue={value || CATEGORY_OPTIONS[0]?.key}
                onValueChange={(v) => onChange(String(v))}
                dropdownIconColor={isDark ? "rgba(255,255,255,0.8)" : "rgba(15,23,42,0.7)"}
                style={{ color: textColor }}
                itemStyle={{ color: textColor, fontSize: 16 }}
            >
                {CATEGORY_OPTIONS.map((c) => (
                    <Picker.Item key={c.key} label={c.label} value={c.key} />
                ))}
            </Picker>
        </View>
    );
}

function DateField({
    valueYmd,
    onChangeYmd,
    disabled,
    isDark,
    borderColor,
    bgColor,
    textColor,
    mutedColor,
}: {
    valueYmd: string;
    onChangeYmd: (v: string) => void;
    disabled: boolean;
    isDark: boolean;
    borderColor: string;
    bgColor: string;
    textColor: string;
    mutedColor: string;
}) {
    const [show, setShow] = React.useState(false);
    const { glassStyle } = useGlassStyle();
    const valueDate = React.useMemo(() => dateFromYmd(valueYmd), [valueYmd]);

    function onChange(_: DateTimePickerEvent, selected?: Date) {
        if (!selected) {
            setShow(false);
            return;
        }
        onChangeYmd(ymdFromDate(selected));
        if (Platform.OS === "android") setShow(false);
    }

    return (
        <>
            <Pressable
                disabled={disabled}
                onPress={() => setShow(true)}
                style={({ pressed }) => [
                    styles.selectField,
                    {
                        opacity: pressed ? 0.9 : 1,
                        borderColor,
                        backgroundColor: bgColor,
                    },
                ]}
            >
                <Text style={[typography.footnote, { color: textColor }]}>
                    {valueYmd || "Select date"}
                </Text>
                <Ionicons name="calendar-outline" size={16} color={mutedColor} />
            </Pressable>

            {show ? (
                Platform.OS === "ios" ? (
                    <Modal transparent animationType="fade" onRequestClose={() => setShow(false)}>
                        <View style={StyleSheet.absoluteFill}>
                            <Pressable style={StyleSheet.absoluteFill} onPress={() => setShow(false)}>
                                <View
                                    style={{
                                        flex: 1,
                                        backgroundColor: isDark ? "rgba(0,0,0,0.35)" : "rgba(0,0,0,0.18)",
                                    }}
                                />
                            </Pressable>

                            <View style={[styles.modalOverlay, { backgroundColor: "transparent" }]}>
                                <GlassView
                                    glassEffectStyle={glassStyle}
                                    colorScheme={isDark ? "dark" : "light"}
                                    style={[styles.dateSheet, { borderColor }]}
                                >
                                    <View style={[styles.selectHeader, { borderBottomColor: borderColor }]}>
                                        <Text style={[typography.subheadlineEmphasized, { color: textColor }]}>Select date</Text>
                                        <Text style={[typography.caption1, { color: mutedColor, marginTop: 2 }]}>
                                            Pick a day
                                        </Text>
                                    </View>

                                    <View style={{ padding: 12 }}>
                                        <DateTimePicker
                                            value={valueDate}
                                            mode="date"
                                            display="spinner"
                                            onChange={onChange}
                                            themeVariant={isDark ? "dark" : "light"}
                                        />
                                    </View>

                                    <View style={[styles.selectFooter, { borderTopColor: borderColor }]}>
                                        <Pressable
                                            onPress={() => setShow(false)}
                                            style={({ pressed }) => [{ opacity: pressed ? 0.88 : 1 }]}
                                        >
                                            <GlassView
                                                glassEffectStyle={glassStyle}
                                                isInteractive
                                                colorScheme={isDark ? "dark" : "light"}
                                                style={styles.doneBtn}
                                            >
                                                <Text style={[styles.doneBtnText, { color: isDark ? "rgba(255,255,255,0.88)" : "#1a1a1a" }]}>Done</Text>
                                            </GlassView>
                                        </Pressable>
                                    </View>
                                </GlassView>
                            </View>
                        </View>
                    </Modal>
                ) : (
                    <DateTimePicker value={valueDate} mode="date" display="default" onChange={onChange} />
                )
            ) : null}
        </>
    );
}

export default function AddCostModal({ open, onClose }: Props) {
    const { resolvedTheme } = useTheme();
    const { glassStyle } = useGlassStyle();
    const isDark = resolvedTheme === "dark";
    const { user } = useAuth();

    const members: Member[] = useMemo(() => {
        return ((user as any)?.house?.members ?? []) as Member[];
    }, [user]);

    const currentUserId = (user as any)?._id as string | undefined;

    const makeEmptyItem = (): CostItemForm => ({
        name: "",
        amount: "",
        category: "",
        paidBy: currentUserId ?? "",
        sharedBy: currentUserId ? [currentUserId] : [],
        date: ymdToday(),
        notes: "",
    });

    const [categorized, setCategorized] = useState(false);
    const [items, setItems] = useState<CostItemForm[]>([makeEmptyItem()]);
    const [error, setError] = useState<string | null>(null);

    const add = useAddCost();
    const saving = add.isPending;

    // ---- Receipt scanning ----
    const receiptScan = useReceiptScan();
    const scanning = receiptScan.busy;
    const [receipt, setReceipt] = useState<ParsedReceipt | null>(null);

    function fillFromReceipt(parsed: ParsedReceipt) {
        const date = parsed.date || ymdToday();
        const notes = parsed.store ? `${parsed.store} receipt` : "";
        setReceipt(parsed);
        setCategorized(parsed.items.length > 1);
        setItems(
            parsed.items.map((it) => ({
                ...makeEmptyItem(),
                name: it.name,
                amount: it.amount.toFixed(2),
                category: it.category,
                date,
                notes,
            }))
        );
    }

    async function runReceiptScan(source: ReceiptScanSource) {
        setError(null);
        try {
            const parsed = await receiptScan.scan(source);
            if (!parsed) return; // cancelled
            if (!parsed.items.length) {
                setError(parsed.warnings[0] || "No items found on that receipt. Try a clearer photo.");
                return;
            }
            fillFromReceipt(parsed);
        } catch (e: any) {
            setError(e?.response?.data?.message || e?.message || "Couldn't scan the receipt. Please try again.");
        }
    }

    function openScanMenu() {
        if (Platform.OS === "ios") {
            ActionSheetIOS.showActionSheetWithOptions(
                { title: "Scan receipt", options: ["Take photo", "Choose from gallery", "Cancel"], cancelButtonIndex: 2 },
                (i) => {
                    if (i === 0) runReceiptScan("camera");
                    if (i === 1) runReceiptScan("library");
                }
            );
            return;
        }
        Alert.alert("Scan receipt", undefined, [
            { text: "Take photo", onPress: () => runReceiptScan("camera") },
            { text: "Choose from gallery", onPress: () => runReceiptScan("library") },
            { text: "Cancel", style: "cancel" },
        ]);
    }

    React.useEffect(() => {
        if (!open) return;
        setError(null);
        setReceipt(null);
        setCategorized(false);
        setItems([makeEmptyItem()]);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    // ✅ Copy the CreateHouse "glass" system
    const T = useMemo(() => {
        const modalBgGrad = isDark
            ? ["rgba(2,6,23,0.58)", "rgba(15,23,42,0.46)", "rgba(2,6,23,0.38)"]
            : ["rgba(255,255,255,0.78)", "rgba(255,255,255,0.62)", "rgba(255,255,255,0.52)"];

        const glowA = isDark
            ? ["rgba(79,70,229,0.20)", "rgba(168,85,247,0.10)", "rgba(0,0,0,0)"]
            : ["rgba(79,70,229,0.22)", "rgba(168,85,247,0.10)", "rgba(0,0,0,0)"];

        const border = isDark ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.10)";
        const headerBorder = isDark ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.06)";

        const text = isDark ? "rgba(255,255,255,0.92)" : "#0F172A";
        const muted = isDark ? "rgba(148,163,184,0.82)" : "#64748B";

        const inputBg = isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.045)";
        const inputBorder = isDark ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.10)";

        const primary = "#4F46E5";
        const danger = isDark ? "#FCA5A5" : "#B91C1C";

        const shadow = isDark
            ? {
                shadowColor: "#000",
                shadowOpacity: 0.6,
                shadowRadius: 36,
                shadowOffset: { width: 0, height: 18 },
                elevation: 16,
            }
            : {
                shadowColor: "#000",
                shadowOpacity: 0.14,
                shadowRadius: 28,
                shadowOffset: { width: 0, height: 14 },
                elevation: 12,
            };

        return {
            modalBgGrad,
            glowA,
            border,
            headerBorder,
            text,
            muted,
            inputBg,
            inputBorder,
            primary,
            danger,
            shadow,
        };
    }, [isDark]);

    function updateItem(index: number, patch: Partial<CostItemForm>) {
        setItems((prev) => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));
    }

    function addItem() {
        setItems((prev) => [...prev, makeEmptyItem()]);
    }

    function removeItem(index: number) {
        setItems((prev) => {
            if (prev.length <= 1) return prev;
            return prev.filter((_, i) => i !== index);
        });
    }

    function toggleSharedMember(index: number, memberId: string) {
        setItems((prev) =>
            prev.map((item, i) => {
                if (i !== index) return item;
                const exists = item.sharedBy.includes(memberId);
                const next = exists ? item.sharedBy.filter((id) => id !== memberId) : [...item.sharedBy, memberId];
                return { ...item, sharedBy: next };
            })
        );
    }

    function selectAllShared(index: number) {
        setItems((prev) =>
            prev.map((item, i) => (i === index ? { ...item, sharedBy: members.map((m) => m._id) } : item))
        );
    }

    function selectJustMeShared(index: number) {
        if (!currentUserId) return;
        setItems((prev) => prev.map((item, i) => (i === index ? { ...item, sharedBy: [currentUserId] } : item)));
    }

    // ---- Apply to all items (receipt review) ----
    function applyPaidByToAll(memberId: string) {
        setItems((prev) => prev.map((it) => ({ ...it, paidBy: memberId })));
    }

    function applySharedToAll(ids: string[]) {
        setItems((prev) => prev.map((it) => ({ ...it, sharedBy: ids })));
    }

    function toggleSharedForAll(memberId: string) {
        setItems((prev) => {
            const everyoneHasIt = prev.every((it) => it.sharedBy.includes(memberId));
            return prev.map((it) => ({
                ...it,
                sharedBy: everyoneHasIt
                    ? it.sharedBy.filter((id) => id !== memberId)
                    : Array.from(new Set([...it.sharedBy, memberId])),
            }));
        });
    }

    const allPaidBy = items.length > 0 && items.every((it) => it.paidBy === items[0].paidBy) ? items[0].paidBy : null;
    const itemsTotal = items.reduce((sum, it) => sum + (Number(it.amount) || 0), 0);

    function buildPayload() {
        if (!members.length) throw new Error("No members in this house. You cannot add a cost yet.");

        for (const item of items) {
            if (!item.name.trim()) throw new Error("Each item must have a name.");
            if (!item.amount || Number(item.amount) <= 0) throw new Error("Each item must have an amount greater than 0.");
            if (!item.category.trim()) throw new Error("Each item must have a category.");
            if (!item.paidBy) throw new Error("Each item must have a 'Paid by' user.");
            if (!item.sharedBy.length) throw new Error("Each item must have at least 1 shared member.");
        }

        return {
            categorized,
            costs: items.map((i) => ({
                name: i.name.trim(),
                amount: Number(i.amount),
                category: i.category.trim(),
                paidBy: i.paidBy,
                sharedBy: i.sharedBy,
                date: i.date ? new Date(i.date).toISOString() : undefined,
                notes: i.notes?.trim() || undefined,
            })),
        };
    }

    function handleSave() {
        setError(null);
        try {
            const payload = buildPayload();
            add.mutate(payload as any, {
                onSuccess: () => onClose(),
                onError: (err: any) => {
                    setError(err?.response?.data?.message || err?.message || "Failed to save cost");
                },
            });
        } catch (e: any) {
            setError(e?.message || "Invalid form data");
        }
    }

    return (
        <Modal
            visible={open}
            animationType="slide"
            presentationStyle="pageSheet"
            onRequestClose={() => !saving && !scanning && onClose()}
        >
            <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.kav}>
                <View style={[styles.modal, { backgroundColor: isDark ? "#0a0a0a" : "#ffffff" }]}>
                                {/* Header */}
                                <View style={[styles.header, { borderBottomColor: T.headerBorder }]}>
                                    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
                                        <View style={[styles.iconPill, { borderColor: T.border, backgroundColor: T.inputBg }]}>
                                            <Ionicons name={receipt ? "receipt-outline" : "add"} size={18} color={T.text} />
                                        </View>

                                        <View style={{ flex: 1 }}>
                                            <Text style={[styles.h1, { color: T.text }]}>{receipt ? "Review receipt" : "Add cost"}</Text>
                                        </View>
                                    </View>

                                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                                        <Pressable
                                            onPress={handleSave}
                                            disabled={saving}
                                            style={({ pressed }) => [{ opacity: pressed ? 0.92 : 1 }]}
                                        >
                                            <GlassView
                                                glassEffectStyle={glassStyle}
                                                isInteractive={!saving}
                                                tintColor="#FF9500"
                                                colorScheme={isDark ? "dark" : "light"}
                                                style={styles.headerSaveBtn}
                                            >
                                                {saving ? (
                                                    <ActivityIndicator color="#fff" size="small" />
                                                ) : (
                                                    <Text style={[typography.subheadlineEmphasized, { color: "#fff" }]}>Save</Text>
                                                )}
                                            </GlassView>
                                        </Pressable>

                                        <Pressable
                                            onPress={() => !saving && onClose()}
                                            disabled={saving}
                                            hitSlop={10}
                                            style={({ pressed }) => [{ opacity: pressed ? 0.75 : 1 }]}
                                        >
                                            <GlassView
                                                glassEffectStyle={glassStyle}
                                                isInteractive={!saving}
                                                colorScheme={isDark ? "dark" : "light"}
                                                style={styles.closeBtn}
                                            >
                                                <Ionicons name="close" size={18} color={T.text} />
                                            </GlassView>
                                        </Pressable>
                                    </View>
                                </View>

                                {/* Scan receipt + Categorized toggle */}
                                <View style={[styles.toggleRow, { flexDirection: "row", gap: 10 }]}>
                                    <Pressable
                                        disabled={saving || scanning}
                                        onPress={openScanMenu}
                                        accessibilityLabel="Scan receipt"
                                        style={({ pressed }) => [{ opacity: pressed ? 0.9 : 1 }]}
                                    >
                                        <GlassView
                                            glassEffectStyle={glassStyle}
                                            isInteractive={!saving && !scanning}
                                            tintColor="rgba(255,149,0,0.25)"
                                            colorScheme={isDark ? "dark" : "light"}
                                            style={[styles.toggleBtn, { borderColor: T.border }]}
                                        >
                                            <Ionicons name="scan-outline" size={16} color={T.text} />
                                            <Text style={[styles.toggleText, { color: T.text }]}>
                                                {receipt ? "Rescan" : "Scan receipt"}
                                            </Text>
                                        </GlassView>
                                    </Pressable>
                                    <View style={{ flex: 1 }}>
                                    <Pressable
                                        disabled={saving}
                                        onPress={() => {
                                            setCategorized((prev) => {
                                                const next = !prev;
                                                setItems((prevItems) => {
                                                    if (!next) return [prevItems[0] ?? makeEmptyItem()];
                                                    return prevItems.length ? prevItems : [makeEmptyItem()];
                                                });
                                                return next;
                                            });
                                        }}
                                        style={({ pressed }) => [{ opacity: pressed ? 0.9 : 1 }]}
                                    >
                                        <GlassView
                                            glassEffectStyle={glassStyle}
                                            isInteractive={!saving}
                                            colorScheme={isDark ? "dark" : "light"}
                                            style={[styles.toggleBtn, { borderColor: T.border }]}
                                        >
                                            <View
                                                style={[
                                                    styles.checkbox,
                                                    { borderColor: T.border, backgroundColor: categorized ? T.primary : "transparent" },
                                                ]}
                                            />
                                            <Text style={[styles.toggleText, { color: T.text }]}>Categorized</Text>
                                            <Text style={[styles.toggleHint, { color: T.muted }]}>
                                                {categorized ? "Multiple items" : "Single item"}
                                            </Text>
                                        </GlassView>
                                    </Pressable>
                                    </View>
                                </View>

                                {/* Body */}
                                <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                                    {receipt ? (
                                        <View style={[styles.receiptBox, { borderColor: T.inputBorder, backgroundColor: T.inputBg }]}>
                                            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                                                <Text style={[styles.blockTitle, { color: T.text }]} numberOfLines={1}>
                                                    {receipt.store || "Scanned receipt"}
                                                </Text>
                                                <Text style={[styles.blockTitle, { color: T.text }]}>
                                                    {receipt.total !== null ? `$${receipt.total.toFixed(2)}` : ""}
                                                </Text>
                                            </View>
                                            <Text style={[styles.blockSub, { color: T.muted }]}>
                                                {items.length} item{items.length === 1 ? "" : "s"} · ${itemsTotal.toFixed(2)}
                                                {receipt.date ? ` · ${receipt.date}` : ""}
                                            </Text>

                                            {receipt.adjustments.map((adj, i) => (
                                                <Text key={`adj-${i}`} style={[styles.blockSub, { color: T.muted, marginTop: 6 }]}>
                                                    {adj.label}: {adj.amount < 0 ? "-" : "+"}${Math.abs(adj.amount).toFixed(2)} (not saved as an item; adjust an item if you want it split)
                                                </Text>
                                            ))}

                                            {receipt.warnings.map((w, i) => (
                                                <View key={`warn-${i}`} style={[styles.warningBox, { borderColor: "rgba(245,158,11,0.35)" }]}>
                                                    <Ionicons name="warning-outline" size={14} color="#F59E0B" />
                                                    <Text style={[styles.blockSub, { color: isDark ? "#FCD34D" : "#B45309", flex: 1, marginTop: 0 }]}>{w}</Text>
                                                </View>
                                            ))}

                                            {/* Apply to all items */}
                                            <Text style={[styles.label, { color: T.muted, marginTop: 14 }]}>Paid by (all items)</Text>
                                            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
                                                {members.map((m) => {
                                                    const active = allPaidBy === m._id;
                                                    return (
                                                        <Pressable
                                                            key={`all-paid-${m._id}`}
                                                            disabled={saving}
                                                            onPress={() => applyPaidByToAll(m._id)}
                                                            style={({ pressed }) => [{ opacity: pressed ? 0.9 : 1 }]}
                                                        >
                                                            <GlassView
                                                                glassEffectStyle={glassStyle}
                                                                isInteractive={!saving}
                                                                tintColor={active ? "rgba(79,70,229,0.55)" : isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.045)"}
                                                                colorScheme={isDark ? "dark" : "light"}
                                                                style={[styles.sharedChip, { borderColor: active ? "rgba(79,70,229,0.45)" : T.border }]}
                                                            >
                                                                <Text style={{ color: T.text, fontWeight: "600", fontSize: 13 }}>{m.name}</Text>
                                                            </GlassView>
                                                        </Pressable>
                                                    );
                                                })}
                                            </View>

                                            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 14 }}>
                                                <Text style={[styles.label, { color: T.muted }]}>Shared by (all items)</Text>
                                                <View style={{ flexDirection: "row", gap: 14 }}>
                                                    <Pressable disabled={saving} onPress={() => applySharedToAll(members.map((m) => m._id))} style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}>
                                                        <Text style={{ color: T.text, fontWeight: "600" }}>All</Text>
                                                    </Pressable>
                                                    {currentUserId ? (
                                                        <Pressable disabled={saving} onPress={() => applySharedToAll([currentUserId])} style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}>
                                                            <Text style={{ color: T.text, fontWeight: "600" }}>Just me</Text>
                                                        </Pressable>
                                                    ) : null}
                                                </View>
                                            </View>
                                            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
                                                {members.map((m) => {
                                                    const checked = items.every((it) => it.sharedBy.includes(m._id));
                                                    return (
                                                        <Pressable
                                                            key={`all-shared-${m._id}`}
                                                            disabled={saving}
                                                            onPress={() => toggleSharedForAll(m._id)}
                                                            style={({ pressed }) => [{ opacity: pressed ? 0.9 : 1 }]}
                                                        >
                                                            <GlassView
                                                                glassEffectStyle={glassStyle}
                                                                isInteractive={!saving}
                                                                tintColor={checked ? "rgba(16,185,129,0.55)" : isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.045)"}
                                                                colorScheme={isDark ? "dark" : "light"}
                                                                style={[styles.sharedChip, { borderColor: checked ? "rgba(16,185,129,0.45)" : T.border }]}
                                                            >
                                                                <View style={[styles.dot, { backgroundColor: checked ? "rgba(16,185,129,1)" : isDark ? "rgba(148,163,184,0.35)" : "rgba(100,116,139,0.35)" }]} />
                                                                <Text style={{ color: T.text, fontWeight: "600", fontSize: 13 }}>{m.name}</Text>
                                                            </GlassView>
                                                        </Pressable>
                                                    );
                                                })}
                                            </View>
                                            <Text style={[styles.blockSub, { color: T.muted, marginTop: 10 }]}>
                                                You can still change any single item below.
                                            </Text>
                                        </View>
                                    ) : null}

                                    {items.map((item, index) => (
                                        <View key={index}>
                                            <View style={styles.blockHeader}>
                                                <View style={{ flex: 1 }}>
                                                    <Text style={[styles.blockTitle, { color: T.text }]}>
                                                        {categorized ? `Item ${index + 1}` : "Cost details"}
                                                    </Text>
                                                    <Text style={[styles.blockSub, { color: T.muted }]}>
                                                        {categorized ? "This item will be tracked separately." : "One combined cost entry."}
                                                    </Text>
                                                </View>

                                                {categorized && items.length > 1 ? (
                                                    <Pressable
                                                        disabled={saving}
                                                        onPress={() => removeItem(index)}
                                                        style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}
                                                    >
                                                        <Text style={{ color: T.danger, fontWeight: "600" }}>Remove</Text>
                                                    </Pressable>
                                                ) : null}
                                            </View>

                                            <Text style={[styles.label, { color: T.muted }]}>Name</Text>
                                            <TextInput
                                                value={item.name}
                                                onChangeText={(v) => updateItem(index, { name: v })}
                                                placeholder="Eg. Groceries"
                                                placeholderTextColor={isDark ? "rgba(148,163,184,0.55)" : "rgba(100,116,139,0.65)"}
                                                style={[
                                                    styles.input,
                                                    { color: T.text, backgroundColor: T.inputBg, borderColor: T.inputBorder },
                                                ]}
                                            />

                                            <Text style={[styles.label, { color: T.muted, marginTop: 12 }]}>Amount (AUD)</Text>
                                            <TextInput
                                                value={item.amount}
                                                onChangeText={(v) => updateItem(index, { amount: v })}
                                                placeholder="0.00"
                                                keyboardType="decimal-pad"
                                                placeholderTextColor={isDark ? "rgba(148,163,184,0.55)" : "rgba(100,116,139,0.65)"}
                                                style={[
                                                    styles.input,
                                                    { color: T.text, backgroundColor: T.inputBg, borderColor: T.inputBorder },
                                                ]}
                                            />

                                            <Text style={[styles.label, { color: T.muted, marginTop: 12 }]}>Paid by</Text>
                                            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 10 }}>
                                                {members.map((m) => {
                                                    const active = item.paidBy === m._id;
                                                    return (
                                                        <Pressable
                                                            key={m._id}
                                                            disabled={saving}
                                                            onPress={() => updateItem(index, { paidBy: m._id })}
                                                            style={({ pressed }) => [{ opacity: pressed ? 0.9 : 1 }]}
                                                        >
                                                            <GlassView
                                                                glassEffectStyle={glassStyle}
                                                                isInteractive={!saving}
                                                                tintColor={active ? "rgba(79,70,229,0.55)" : isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.045)"}
                                                                colorScheme={isDark ? "dark" : "light"}
                                                                style={[
                                                                    styles.memberChip,
                                                                    { borderColor: active ? "rgba(79,70,229,0.45)" : T.border },
                                                                ]}
                                                            >
                                                                <View style={[styles.avatar, { borderColor: T.border }]}>
                                                                    <Text style={{ color: T.text, fontWeight: "600", fontSize: 11 }}>
                                                                        {initials(m.name)}
                                                                    </Text>
                                                                </View>

                                                                <View style={{ minWidth: 140 }}>
                                                                    <Text numberOfLines={1} style={{ color: T.text, fontWeight: "600", fontSize: 13 }}>
                                                                        {m.name}
                                                                    </Text>
                                                                    <Text numberOfLines={1} style={{ color: T.muted, fontWeight: "400", fontSize: 12 }}>
                                                                        {m.email}
                                                                    </Text>
                                                                </View>
                                                            </GlassView>
                                                        </Pressable>
                                                    );
                                                })}
                                            </View>

                                            <Text style={[styles.label, { color: T.muted, marginTop: 12 }]}>Date</Text>
                                            <DateField
                                                valueYmd={item.date}
                                                onChangeYmd={(v) => updateItem(index, { date: v })}
                                                disabled={saving}
                                                isDark={isDark}
                                                borderColor={T.inputBorder}
                                                bgColor={T.inputBg}
                                                textColor={T.text}
                                                mutedColor={T.muted}
                                            />

                                            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 14 }}>
                                                <Text style={[styles.label, { color: T.muted }]}>Shared by</Text>

                                                <View style={{ flexDirection: "row", gap: 14 }}>
                                                    <Pressable disabled={saving} onPress={() => selectAllShared(index)} style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}>
                                                        <Text style={{ color: T.text, fontWeight: "600" }}>All</Text>
                                                    </Pressable>

                                                    {currentUserId ? (
                                                        <Pressable disabled={saving} onPress={() => selectJustMeShared(index)} style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}>
                                                            <Text style={{ color: T.text, fontWeight: "600" }}>Just me</Text>
                                                        </Pressable>
                                                    ) : null}
                                                </View>
                                            </View>

                                            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 10 }}>
                                                {members.map((m) => {
                                                    const checked = item.sharedBy.includes(m._id);
                                                    return (
                                                        <Pressable
                                                            key={m._id}
                                                            disabled={saving}
                                                            onPress={() => toggleSharedMember(index, m._id)}
                                                            style={({ pressed }) => [{ opacity: pressed ? 0.9 : 1 }]}
                                                        >
                                                            <GlassView
                                                                glassEffectStyle={glassStyle}
                                                                isInteractive={!saving}
                                                                tintColor={checked ? "rgba(16,185,129,0.55)" : isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.045)"}
                                                                colorScheme={isDark ? "dark" : "light"}
                                                                style={[
                                                                    styles.sharedChip,
                                                                    { borderColor: checked ? "rgba(16,185,129,0.45)" : T.border },
                                                                ]}
                                                            >
                                                                <View
                                                                    style={[
                                                                        styles.dot,
                                                                        {
                                                                            backgroundColor: checked
                                                                                ? "rgba(16,185,129,1)"
                                                                                : isDark
                                                                                    ? "rgba(148,163,184,0.35)"
                                                                                    : "rgba(100,116,139,0.35)",
                                                                        },
                                                                    ]}
                                                                />
                                                                <Text style={{ color: T.text, fontWeight: "600", fontSize: 13 }}>{m.name}</Text>
                                                            </GlassView>
                                                        </Pressable>
                                                    );
                                                })}
                                            </View>

                                            {item.sharedBy.length === 0 ? (
                                                <Text style={{ marginTop: 10, color: T.danger, fontWeight: "600", fontSize: 12 }}>
                                                    Select at least 1 member.
                                                </Text>
                                            ) : null}

                                            <Text style={[styles.label, { color: T.muted, marginTop: 14 }]}>Category</Text>
                                            <CategorySelect
                                                value={item.category}
                                                onChange={(v) => updateItem(index, { category: v })}
                                                disabled={saving}
                                                isDark={isDark}
                                                borderColor={T.inputBorder}
                                                bgColor={T.inputBg}
                                                textColor={T.text}
                                                mutedColor={T.muted}
                                            />

                                            <Text style={[styles.label, { color: T.muted, marginTop: 14 }]}>Notes (optional)</Text>
                                            <TextInput
                                                value={item.notes}
                                                onChangeText={(v) => updateItem(index, { notes: v })}
                                                placeholder="Eg. Coles run, split equally."
                                                placeholderTextColor={isDark ? "rgba(148,163,184,0.55)" : "rgba(100,116,139,0.65)"}
                                                multiline
                                                style={[
                                                    styles.input,
                                                    styles.textarea,
                                                    { color: T.text, backgroundColor: T.inputBg, borderColor: T.inputBorder },
                                                ]}
                                            />

                                            {categorized && index < items.length - 1 ? (
                                                <View
                                                    style={[
                                                        styles.itemDivider,
                                                        { backgroundColor: T.headerBorder },
                                                    ]}
                                                />
                                            ) : null}
                                        </View>
                                    ))}

                                    {categorized ? (
                                        <Pressable disabled={saving} onPress={addItem} style={({ pressed }) => [{ opacity: pressed ? 0.92 : 1 }]}>
                                            <GlassView
                                                glassEffectStyle={glassStyle}
                                                isInteractive={!saving}
                                                colorScheme={isDark ? "dark" : "light"}
                                                style={[styles.addItemBtn, { borderColor: T.inputBorder }]}
                                            >
                                                <Ionicons name="add-circle-outline" size={18} color={T.text} />
                                                <Text style={{ color: T.text, fontWeight: "600" }}>Add another item</Text>
                                            </GlassView>
                                        </Pressable>
                                    ) : null}

                                    {error ? (
                                        <View style={[styles.errorBox, { borderColor: "rgba(239,68,68,0.30)", backgroundColor: "rgba(239,68,68,0.10)" }]}>
                                            <Text style={{ color: T.danger, fontWeight: "600" }}>Can’t save</Text>
                                            <Text style={{ color: T.danger, marginTop: 4, fontWeight: "400" }}>{error}</Text>
                                        </View>
                                    ) : null}
                                </ScrollView>

                                {scanning ? (
                                    <View style={styles.scanOverlay}>
                                        <View style={[styles.scanCard, { backgroundColor: isDark ? "#111827" : "#ffffff" }]}>
                                            <ActivityIndicator color={isDark ? "#fff" : "#0F172A"} />
                                            <Text style={[typography.subheadlineEmphasized, { color: T.text, marginTop: 12 }]}>
                                                {receiptScan.step === "reading" ? "Reading receipt…" : "Finding items…"}
                                            </Text>
                                            <Text style={[typography.caption1, { color: T.muted, marginTop: 4 }]}>
                                                {receiptScan.step === "reading" ? "On your phone" : "This takes a few seconds"}
                                            </Text>
                                        </View>
                                    </View>
                                ) : null}
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1 },
    kav: { flex: 1 },
    modal: {
        flex: 1,
        borderRadius: 24,
        overflow: "hidden",
    },

    header: {
        padding: 16,
        flexDirection: "row",
        alignItems: "flex-start",
        justifyContent: "space-between",
        // borderBottomWidth: StyleSheet.hairlineWidth,
        gap: 10,
    },
    iconPill: {
        height: 36,
        width: 36,
        borderRadius: 14,
        // borderWidth: StyleSheet.hairlineWidth,
        alignItems: "center",
        justifyContent: "center",
    },
    closeBtn: {
        height: 36,
        width: 36,
        borderRadius: 18,
        // borderWidth: StyleSheet.hairlineWidth,
        alignItems: "center",
        justifyContent: "center",
    },

    h1: { ...typography.headline },

    headerSaveBtn: {
        height: 36,
        minWidth: 64,
        paddingHorizontal: 16,
        borderRadius: 18,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
    },

    toggleRow: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6 },
    toggleBtn: {
        minHeight: 34,
        paddingVertical: 6,
        paddingHorizontal: 12,
        borderRadius: 16,
        // borderWidth: StyleSheet.hairlineWidth,
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        overflow: "hidden",
    },
    checkbox: { height: 14, width: 14, borderRadius: 5, 
        // borderWidth: StyleSheet.hairlineWidth 
    },
    toggleText: { ...typography.footnoteEmphasized },
    toggleHint: { ...typography.caption1, marginLeft: "auto" },

    body: { padding: 16, paddingBottom: 40, gap: 14 },

    block: {
        borderRadius: 16,
        // borderWidth: StyleSheet.hairlineWidth,
        padding: 14,
    },
    blockHeader: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginBottom: 8 },
    blockTitle: { ...typography.footnoteEmphasized },
    blockSub: { ...typography.caption1, marginTop: 2 },

    label: { ...typography.caption1 },

    input: {
        marginTop: 8,
        // borderWidth: StyleSheet.hairlineWidth,
        borderRadius: 12,
        paddingHorizontal: 12,
        paddingVertical: Platform.OS === "ios" ? 12 : 10,
        fontSize: 14,
        fontWeight: "500",
    },
    textarea: { minHeight: 92, textAlignVertical: "top" },

    memberChip: {
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        minHeight: 44,
        paddingVertical: 7,
        paddingHorizontal: 12,
        borderRadius: 14,
        // borderWidth: StyleSheet.hairlineWidth,
        overflow: "hidden",
    },
    avatar: {
        height: 30,
        width: 30,
        borderRadius: 999,
        // borderWidth: StyleSheet.hairlineWidth,
        alignItems: "center",
        justifyContent: "center",
    },

    sharedChip: {
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        minHeight: 30,
        paddingVertical: 5,
        paddingHorizontal: 12,
        borderRadius: 999,
        // borderWidth: StyleSheet.hairlineWidth,
        overflow: "hidden",
    },
    dot: { height: 8, width: 8, borderRadius: 999 },

    addItemBtn: {
        marginTop: 4,
        minHeight: 38,
        borderRadius: 16,
        // borderWidth: StyleSheet.hairlineWidth,
        paddingVertical: 8,
        paddingHorizontal: 12,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        overflow: "hidden",
    },
    itemDivider: {
        height: StyleSheet.hairlineWidth,
        marginTop: 18,
        marginBottom: 4,
        opacity: 0.9,
    },

    scanOverlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: "rgba(0,0,0,0.35)",
        alignItems: "center",
        justifyContent: "center",
    },
    scanCard: {
        minWidth: 200,
        borderRadius: 20,
        paddingVertical: 22,
        paddingHorizontal: 24,
        alignItems: "center",
    },
    receiptBox: {
        borderRadius: 16,
        padding: 14,
    },
    warningBox: {
        marginTop: 8,
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 6,
        borderRadius: 10,
        padding: 8,
        backgroundColor: "rgba(245,158,11,0.10)",
    },

    errorBox: { borderRadius: 16,
        // borderWidth: StyleSheet.hairlineWidth,
        padding: 12 },

    // ---- Category/date select modal styles ----
    pickerWrap: {
        marginTop: 8,
        borderRadius: 12,
        overflow: "hidden",
    },

    selectField: {
        marginTop: 8,
        // borderWidth: StyleSheet.hairlineWidth,
        borderRadius: 12,
        paddingHorizontal: 12,
        paddingVertical: 12,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
    },

    modalOverlay: {
        flex: 1,
        backgroundColor: "rgba(0,0,0,0.35)",
        justifyContent: "center",
        padding: 18,
    },

    dateSheet: {
        borderRadius: 16,
        overflow: "hidden",
        maxHeight: "70%",
        width: "100%",
    },

    selectHeader: {
        padding: 14,
        // borderBottomWidth: StyleSheet.hairlineWidth,
    },
    selectFooter: {
        padding: 12,
        // borderTopWidth: StyleSheet.hairlineWidth,
    },
    doneBtn: {
        minHeight: 40,
        borderRadius: 14,
        paddingVertical: 10,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
    },
    doneBtnText: {
        ...typography.subheadlineEmphasized,
        letterSpacing: 0.2,
    },
});