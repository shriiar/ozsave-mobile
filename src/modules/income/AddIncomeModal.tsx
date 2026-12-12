// src/modules/income/AddIncomeModal.tsx
//
// Add income, in the same iOS "grouped" layout as Add Cost (and built from its pieces):
//   INCOME: name, amount   ·   DETAILS: Received / Expected, date, type   ·   tags and notes (tucked away)
import React, { useMemo, useRef, useState } from "react";
import {
    Modal,
    View,
    Text,
    Pressable,
    ScrollView,
    TextInput,
    Platform,
    KeyboardAvoidingView,
    Keyboard,
    ActivityIndicator,
    Alert,
    StyleSheet,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { GlassView } from "expo-glass-effect";

import { useTheme } from "../../context/ThemeContext";
import { useGlassStyle } from "../../context/GlassStyleContext";
import { typography } from "../../theme/typography";
import { useAddIncome } from "./hooks/useIncomeApi";
import type { AddIncomePayload, IncomeType } from "./api";
import {
    DateRow,
    Expandable,
    FieldError,
    SectionHeader,
    Separator,
    costFormStyles as styles,
    useTokens,
    type Tokens,
    ymdToday,
} from "../cost/AddCostModal";

type Props = { open: boolean; onClose: () => void };

export type Kind = "received" | "expected";

type FormState = {
    name: string;
    amount: string;
    kind: Kind;
    date: string; // YYYY-MM-DD
    incomeType: IncomeType;
    tags: string[];
    notes: string;
};

type Errors = { name?: string; amount?: string };

export const MAX_TAGS = 20;

// Same colours as the dashboard's income card
const TYPE_OPTIONS: { value: IncomeType; label: string; light: string; dark: string }[] = [
    { value: "tfn", label: "TFN", light: "#D63384", dark: "#F0559E" },
    { value: "abn", label: "ABN", light: "#7C3AED", dark: "#9D6BFF" },
    { value: "cash", label: "Cash", light: "#30B0C7", dark: "#40C8E0" },
];

export function validateIncome(form: { name: string; amount: string }): Errors {
    const e: Errors = {};
    const name = form.name.trim();
    if (!name) e.name = "Name is required.";
    else if (name.length < 3) e.name = "Name needs at least 3 characters.";
    else if (name.length > 30) e.name = "Name must be 30 characters or less.";
    if (!form.amount) e.amount = "Amount is required.";
    else if (!(Number(form.amount) > 0)) e.amount = "Amount must be more than $0.";
    return e;
}

/** Received | Expected, in the same neutral iOS style as the dashboard switches. */
export function KindSwitch({ value, onChange, disabled, isDark, T }: { value: Kind; onChange: (k: Kind) => void; disabled: boolean; isDark: boolean; T: Tokens }) {
    return (
        <View style={[incomeFormStyles.segment, { backgroundColor: isDark ? "rgba(118,118,128,0.24)" : "rgba(118,118,128,0.12)" }]}>
            {(["received", "expected"] as Kind[]).map((k) => {
                const active = value === k;
                return (
                    <Pressable
                        key={k}
                        disabled={disabled}
                        onPress={() => onChange(k)}
                        style={[
                            incomeFormStyles.segItem,
                            active
                                ? {
                                      backgroundColor: isDark ? "rgba(255,255,255,0.20)" : "#FFFFFF",
                                      borderWidth: StyleSheet.hairlineWidth,
                                      borderColor: isDark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.08)",
                                  }
                                : null,
                        ]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                    >
                        <Text style={[active ? typography.footnoteEmphasized : typography.footnote, { color: T.text }]}>
                            {k === "received" ? "Received" : "Expected"}
                        </Text>
                    </Pressable>
                );
            })}
        </View>
    );
}

/** TFN / ABN / Cash as chips with the dashboard colours; the picked one gets the soft orange. */
export function TypeChips<V extends IncomeType | "all" = IncomeType>({
    value,
    onChange,
    disabled,
    isDark,
    T,
    allLabel,
}: {
    value: V;
    onChange: (t: V) => void;
    disabled: boolean;
    isDark: boolean;
    T: Tokens;
    /** Adds a first chip that means "any type" (used by the filter). */
    allLabel?: string;
}) {
    const allActive = value === "all";
    return (
        <View style={incomeFormStyles.typeRow}>
            {allLabel ? (
                <Pressable
                    disabled={disabled}
                    onPress={() => onChange("all" as V)}
                    style={({ pressed }) => [
                        incomeFormStyles.typeChip,
                        { paddingLeft: 12, backgroundColor: allActive ? T.accentSoft : T.chip, opacity: pressed ? 0.75 : 1 },
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: allActive }}
                >
                    <Text style={[typography.footnoteEmphasized, { color: allActive ? T.accent : T.text, paddingVertical: 3 }]}>{allLabel}</Text>
                </Pressable>
            ) : null}
            {TYPE_OPTIONS.map((o) => {
                const active = value === o.value;
                return (
                    <Pressable
                        key={o.value}
                        disabled={disabled}
                        onPress={() => onChange(o.value as V)}
                        style={({ pressed }) => [
                            incomeFormStyles.typeChip,
                            { backgroundColor: active ? T.accentSoft : T.chip, opacity: pressed ? 0.75 : 1 },
                        ]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                    >
                        <View style={[incomeFormStyles.typeBadge, { backgroundColor: isDark ? o.dark : o.light }]}>
                            {o.value === "cash" ? (
                                <Ionicons name="cash-outline" size={12} color="#FFFFFF" />
                            ) : (
                                <Text style={incomeFormStyles.typeBadgeText}>{o.label}</Text>
                            )}
                        </View>
                        <Text style={[typography.footnoteEmphasized, { color: active ? T.accent : T.text }]}>{o.label}</Text>
                    </Pressable>
                );
            })}
        </View>
    );
}

/** Adds the typed tag(s) to the list: commas split, duplicates and anything past the limit are skipped. */
export function addTags(tags: string[], raw: string) {
    const next = [...tags];
    for (const p of raw.split(",").map((t) => t.trim()).filter(Boolean)) {
        if (!next.some((t) => t.toLowerCase() === p.toLowerCase()) && next.length < MAX_TAGS) next.push(p);
    }
    return next;
}

/** "Add tags or notes" row that opens (eased) to tag chips + a notes field. */
export function TagsAndNotes({
    tags,
    onTags,
    draft,
    onDraft,
    notes,
    onNotes,
    open,
    onToggle,
    disabled,
    T,
}: {
    tags: string[];
    onTags: (t: string[]) => void;
    draft: string;
    onDraft: (v: string) => void;
    notes: string;
    onNotes: (v: string) => void;
    open: boolean;
    onToggle: () => void;
    disabled: boolean;
    T: Tokens;
}) {
    const hasMore = tags.length > 0 || !!notes.trim();
    // Typing a comma or pressing return turns the draft into a tag chip
    const commit = (raw: string) => {
        onTags(addTags(tags, raw));
        onDraft("");
    };
    return (
        <View style={[styles.card, { backgroundColor: T.card }]}>
            <Pressable
                disabled={disabled}
                onPress={() => {
                    if (open) Keyboard.dismiss();
                    onToggle();
                }}
                style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
            >
                <Text style={[typography.body, { color: T.accent, flex: 1 }]}>
                    {hasMore && !open ? "Tags and notes" : "Add tags or notes"}
                </Text>
                <Ionicons name={open ? "chevron-up" : "chevron-down"} size={16} color={T.placeholder} />
            </Pressable>
            <Expandable open={open}>
                <Separator T={T} />
                <View style={incomeFormStyles.tagsWrap}>
                    {tags.map((t) => (
                        <Pressable
                            key={t}
                            disabled={disabled}
                            onPress={() => onTags(tags.filter((x) => x !== t))}
                            style={({ pressed }) => [incomeFormStyles.tagChip, { backgroundColor: T.chip, opacity: pressed ? 0.7 : 1 }]}
                            accessibilityLabel={`Remove tag ${t}`}
                        >
                            <Text style={[typography.footnote, { color: T.text }]}>{t}</Text>
                            <Ionicons name="close" size={12} color={T.muted} />
                        </Pressable>
                    ))}
                    {tags.length < MAX_TAGS ? (
                        <TextInput
                            value={draft}
                            onChangeText={(v) => (v.includes(",") ? commit(v) : onDraft(v))}
                            onSubmitEditing={() => commit(draft)}
                            blurOnSubmit={false}
                            placeholder={tags.length ? "Add tag" : "Add tags, like salary or bonus"}
                            placeholderTextColor={T.placeholder}
                            autoCapitalize="none"
                            returnKeyType="done"
                            editable={!disabled}
                            style={[typography.body, incomeFormStyles.tagInput, { color: T.text }]}
                        />
                    ) : null}
                </View>
                <Separator T={T} />
                <TextInput
                    value={notes}
                    onChangeText={onNotes}
                    placeholder="Notes (optional)"
                    placeholderTextColor={T.placeholder}
                    multiline
                    editable={!disabled}
                    style={[styles.notesInput, { color: T.text }]}
                />
            </Expandable>
        </View>
    );
}

export default function AddIncomeModal({ open, onClose }: Props) {
    const { resolvedTheme } = useTheme();
    const { glassStyle } = useGlassStyle();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);

    const add = useAddIncome();
    const saving = add.isPending;

    const emptyForm = useMemo<FormState>(
        () => ({ name: "", amount: "", kind: "received", date: ymdToday(), incomeType: "tfn", tags: [], notes: "" }),
        // a fresh "today" each time the sheet opens
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [open]
    );

    const [form, setForm] = useState<FormState>(emptyForm);
    const [tagDraft, setTagDraft] = useState("");
    const [moreOpen, setMoreOpen] = useState(false);
    /** Field errors stay hidden until the first Save press, then update live as fields are fixed. */
    const [showErrors, setShowErrors] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const scrollRef = useRef<ScrollView>(null);

    React.useEffect(() => {
        if (!open) return;
        setForm(emptyForm);
        setTagDraft("");
        setMoreOpen(false);
        setShowErrors(false);
        setError(null);
    }, [open, emptyForm]);

    const dirty = JSON.stringify(form) !== JSON.stringify(emptyForm) || tagDraft.trim().length > 0;

    function set<K extends keyof FormState>(field: K, value: FormState[K]) {
        setForm((prev) => ({ ...prev, [field]: value }));
    }

    const errors = validateIncome(form);
    const shown: Errors = showErrors ? errors : {};

    /** X button, swipe down (when changed) and Android back all come through here. */
    function requestClose() {
        if (saving) return;
        if (!dirty) {
            onClose();
            return;
        }
        Alert.alert("Discard this income?", "What you've entered will be lost.", [
            { text: "Keep editing", style: "cancel" },
            { text: "Discard", style: "destructive", onPress: onClose },
        ]);
    }

    function handleSave() {
        setError(null);
        const e = validateIncome(form);
        if (Object.keys(e).length) {
            setShowErrors(true);
            scrollRef.current?.scrollTo({ y: 0, animated: true });
            return;
        }
        // A tag still being typed counts too
        const tags = addTags(form.tags, tagDraft);

        const payload: AddIncomePayload = {
            name: form.name.trim(),
            amount: Number(form.amount),
            date: new Date(form.date).toISOString(),
            source: form.kind === "expected" ? "estimate" : "manual",
            incomeType: form.incomeType,
            status: "confirmed",
            tags: tags.length ? tags : undefined,
            notes: form.notes.trim() || undefined,
        };
        add.mutate(payload, {
            onSuccess: () => onClose(),
            onError: (err: any) => setError(err?.response?.data?.message || err?.message || "Failed to add income"),
        });
    }

    const incomeHasError = !!(shown.name || shown.amount);

    return (
        <Modal
            visible={open}
            animationType="slide"
            presentationStyle="pageSheet"
            allowSwipeDismissal={!dirty && !saving}
            onRequestClose={requestClose}
        >
            <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
                <View style={[styles.modal, { backgroundColor: T.page }]}>
                    {/* Header */}
                    <View style={styles.header}>
                        <Pressable onPress={requestClose} disabled={saving} hitSlop={10}>
                            <GlassView glassEffectStyle={glassStyle} isInteractive={!saving} colorScheme={isDark ? "dark" : "light"} style={styles.closeBtn}>
                                <Ionicons name="close" size={18} color={T.text} />
                            </GlassView>
                        </Pressable>

                        <Text style={[typography.headline, { color: T.text }]}>Add income</Text>

                        <Pressable onPress={handleSave} disabled={saving} style={({ pressed }) => [{ opacity: pressed ? 0.9 : 1 }]}>
                            <GlassView
                                glassEffectStyle={glassStyle}
                                isInteractive={!saving}
                                tintColor={T.accent}
                                colorScheme={isDark ? "dark" : "light"}
                                style={styles.saveBtn}
                            >
                                {saving ? (
                                    <ActivityIndicator color="#fff" size="small" />
                                ) : (
                                    <Text style={[typography.subheadlineEmphasized, { color: "#fff" }]}>Save</Text>
                                )}
                            </GlassView>
                        </Pressable>
                    </View>

                    <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                        {/* Name + amount */}
                        <SectionHeader title="INCOME" T={T} />
                        <View style={[styles.card, { backgroundColor: T.card }, incomeHasError ? { borderWidth: 1, borderColor: T.dangerSoft } : null]}>
                            <TextInput
                                value={form.name}
                                onChangeText={(v) => set("name", v)}
                                placeholder="Name, like Woolworths pay"
                                placeholderTextColor={shown.name ? T.danger : T.placeholder}
                                maxLength={30}
                                editable={!saving}
                                returnKeyType="next"
                                style={[styles.nameInput, incomeFormStyles.fullRow, { color: T.text }]}
                            />
                            <FieldError message={shown.name} T={T} style={{ paddingTop: 0 }} />
                            <Separator T={T} />
                            <View style={styles.row}>
                                <Text style={[styles.rowLabel, { color: T.text }]}>Amount</Text>
                                <View style={styles.amountWrap}>
                                    <Text style={[typography.body, { color: shown.amount ? T.danger : form.amount ? T.text : T.placeholder }]}>$</Text>
                                    <TextInput
                                        value={form.amount}
                                        onChangeText={(v) => set("amount", v.replace(/[^0-9.]/g, ""))}
                                        placeholder="0.00"
                                        placeholderTextColor={shown.amount ? T.danger : T.placeholder}
                                        keyboardType="decimal-pad"
                                        editable={!saving}
                                        style={[styles.amountInput, { color: T.text }]}
                                    />
                                </View>
                            </View>
                            <FieldError message={shown.amount} T={T} style={{ paddingTop: 0 }} />
                        </View>

                        {/* Received or expected, when, and what kind */}
                        <SectionHeader title="DETAILS" T={T} />
                        <View style={[styles.card, { backgroundColor: T.card }]}>
                            <View style={incomeFormStyles.switchWrap}>
                                <KindSwitch value={form.kind} onChange={(k) => set("kind", k)} disabled={saving} isDark={isDark} T={T} />
                            </View>
                            <Separator T={T} />
                            <DateRow
                                label={form.kind === "expected" ? "Expected on" : "Date"}
                                valueYmd={form.date}
                                onChangeYmd={(v) => set("date", v)}
                                disabled={saving}
                                isDark={isDark}
                                T={T}
                            />
                            <Separator T={T} />
                            <View style={incomeFormStyles.typeBlock}>
                                <Text style={[styles.rowLabel, { color: T.text }]}>Type</Text>
                                <TypeChips value={form.incomeType} onChange={(t) => set("incomeType", t)} disabled={saving} isDark={isDark} T={T} />
                            </View>
                        </View>
                        <Text style={[typography.footnote, incomeFormStyles.footnote, { color: T.muted }]}>
                            {form.kind === "expected"
                                ? "Money you're planning on. It counts as expected on the dashboard until you add it as received."
                                : "Money you've already been paid."}
                        </Text>

                        {/* Tags and notes, tucked away until wanted */}
                        <TagsAndNotes
                            tags={form.tags}
                            onTags={(t) => set("tags", t)}
                            draft={tagDraft}
                            onDraft={setTagDraft}
                            notes={form.notes}
                            onNotes={(v) => set("notes", v)}
                            open={moreOpen}
                            onToggle={() => setMoreOpen((v) => !v)}
                            disabled={saving}
                            T={T}
                        />

                        {error ? (
                            <View style={[styles.card, styles.errorCard, { backgroundColor: T.card, borderColor: T.danger }]}>
                                <Text style={[typography.subheadlineEmphasized, { color: T.danger }]}>Can’t save</Text>
                                <Text style={[typography.footnote, { color: T.danger, marginTop: 4 }]}>{error}</Text>
                            </View>
                        ) : null}
                    </ScrollView>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}

export const incomeFormStyles = StyleSheet.create({
    fullRow: { flex: 0, paddingHorizontal: 16, paddingVertical: 14 },
    switchWrap: { paddingHorizontal: 16, paddingVertical: 10 },
    segment: { flexDirection: "row", borderRadius: 9, padding: 2 },
    segItem: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 6, borderRadius: 7 },
    typeBlock: { paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
    typeRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
    typeChip: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6, paddingLeft: 6, paddingRight: 12, borderRadius: 16 },
    typeBadge: { width: 22, height: 22, borderRadius: 6, alignItems: "center", justifyContent: "center" },
    typeBadgeText: { color: "#FFFFFF", fontSize: 8, fontWeight: "800" },
    footnote: { marginTop: -6, marginBottom: 6, marginHorizontal: 16 },
    tagsWrap: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, paddingHorizontal: 16, paddingVertical: 10 },
    tagChip: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 5, paddingHorizontal: 10, borderRadius: 14 },
    tagInput: { flexGrow: 1, minWidth: 120, paddingVertical: 4 },
});
