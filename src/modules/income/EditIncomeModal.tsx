// src/modules/income/EditIncomeModal.tsx
//
// Edit one income, in the same layout as Add Income (and built from its pieces):
//   INCOME: name, amount   ·   DETAILS: Received / Expected, date, type   ·   tags and notes
// Status isn't shown; whatever the income had is sent back unchanged.
import React, { useRef, useState } from "react";
import { Modal, View, Text, Pressable, ScrollView, TextInput, Platform, KeyboardAvoidingView, ActivityIndicator, Alert } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { GlassView } from "expo-glass-effect";
import { useQuery } from "@tanstack/react-query";

import { useTheme } from "../../context/ThemeContext";
import { useGlassStyle } from "../../context/GlassStyleContext";
import { typography } from "../../theme/typography";
import { IncomeApi, type FullIncome, type IncomeSource, type IncomeStatus, type IncomeType } from "./api";
import { useUpdateIncome } from "./hooks/useIncomeApi";
import { DateRow, FieldError, SectionHeader, Separator, costFormStyles as styles, useTokens, ymdFromDate, ymdToday } from "../cost/AddCostModal";
import { KindSwitch, TagsAndNotes, TypeChips, addTags, incomeFormStyles as local, validateIncome, type Kind } from "./AddIncomeModal";

type Props = {
    open: boolean;
    incomeId: string | null;
    onClose: () => void;
};

type FormState = {
    name: string;
    amount: string;
    kind: Kind;
    date: string; // YYYY-MM-DD
    incomeType: IncomeType;
    tags: string[];
    notes: string;
};

const EMPTY: FormState = { name: "", amount: "", kind: "received", date: ymdToday(), incomeType: "tfn", tags: [], notes: "" };

function firstName(name?: string) {
    return (name ?? "").trim().split(/\s+/)[0] || "Someone";
}

export default function EditIncomeModal({ open, incomeId, onClose }: Props) {
    const { resolvedTheme } = useTheme();
    const { glassStyle } = useGlassStyle();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);

    const update = useUpdateIncome();
    const saving = update.isPending;

    const [form, setForm] = useState<FormState>(EMPTY);
    const [initialForm, setInitialForm] = useState<FormState>(EMPTY);
    // Kept from the loaded income and sent back as they were
    const [original, setOriginal] = useState<{ source: IncomeSource; status: IncomeStatus }>({ source: "manual", status: "confirmed" });
    const [tagDraft, setTagDraft] = useState("");
    const [moreOpen, setMoreOpen] = useState(false);
    const [showErrors, setShowErrors] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const scrollRef = useRef<ScrollView>(null);

    const { data: income, isLoading, isError } = useQuery({
        queryKey: ["income", incomeId],
        enabled: open && !!incomeId,
        queryFn: async () => {
            if (!incomeId) throw new Error("Missing incomeId");
            return IncomeApi.getSingleIncome(incomeId);
        },
        staleTime: 0,
        gcTime: 0,
    });
    const loading = !isError && (isLoading || (!income && !!incomeId));

    // Opening: clear the last income straight away so it never flashes
    React.useEffect(() => {
        if (!open) return;
        setForm(EMPTY);
        setInitialForm(EMPTY);
        setTagDraft("");
        setMoreOpen(false);
        setShowErrors(false);
        setError(null);
    }, [open]);

    // The income arrived: fill the form once
    React.useEffect(() => {
        if (!open || !income) return;
        const i: FullIncome = income;
        const loaded: FormState = {
            name: i.name ?? "",
            amount: i.amount != null && Number.isFinite(i.amount) ? Number(i.amount).toFixed(2) : "",
            kind: i.source === "estimate" ? "expected" : "received",
            date: i.date ? ymdFromDate(new Date(i.date)) : ymdToday(), // local day, not UTC
            incomeType: (i.incomeType as IncomeType) ?? "tfn",
            tags: i.tags ?? [],
            notes: i.notes ?? "",
        };
        setForm(loaded);
        setInitialForm(loaded);
        setOriginal({ source: (i.source as IncomeSource) ?? "manual", status: (i.status as IncomeStatus) ?? "confirmed" });
        setMoreOpen(loaded.tags.length > 0 || !!loaded.notes.trim()); // existing tags/notes start open
    }, [open, income]);

    function set<K extends keyof FormState>(field: K, value: FormState[K]) {
        setForm((prev) => ({ ...prev, [field]: value }));
    }

    const dirty = JSON.stringify(form) !== JSON.stringify(initialForm) || tagDraft.trim().length > 0;
    const errors = validateIncome(form);
    const shown = showErrors ? errors : {};

    function requestClose() {
        if (saving) return;
        if (!dirty) {
            onClose();
            return;
        }
        Alert.alert("Discard changes?", "Your changes to this income will be lost.", [
            { text: "Keep editing", style: "cancel" },
            { text: "Discard", style: "destructive", onPress: onClose },
        ]);
    }

    function handleSave() {
        if (!incomeId || loading) return;
        setError(null);
        if (!dirty) {
            onClose(); // nothing changed, nothing to send
            return;
        }
        const e = validateIncome(form);
        if (Object.keys(e).length) {
            setShowErrors(true);
            scrollRef.current?.scrollTo({ y: 0, animated: true });
            return;
        }
        // Switching kind sets the source; otherwise keep what it was (an imported income stays "import")
        const kindChanged = form.kind !== initialForm.kind;
        const source: IncomeSource = kindChanged ? (form.kind === "expected" ? "estimate" : "manual") : original.source;

        update.mutate(
            {
                id: incomeId,
                payload: {
                    name: form.name.trim(),
                    amount: Number(form.amount),
                    date: new Date(form.date).toISOString(),
                    status: original.status,
                    source,
                    incomeType: form.incomeType,
                    tags: addTags(form.tags, tagDraft),
                    notes: form.notes.trim() || null,
                },
            } as any,
            {
                onSuccess: () => onClose(),
                onError: (err: any) => setError(err?.response?.data?.message || err?.message || "Failed to update income"),
            }
        );
    }

    const busy = saving || loading;
    const incomeHasError = !!(shown.name || shown.amount);
    const addedBy = income?.addedBy?.name ? firstName(income.addedBy.name) : null;
    const editedBy =
        income?.updatedBy?.name && income.updatedBy._id !== income.addedBy?._id ? firstName(income.updatedBy.name) : null;

    return (
        <Modal visible={open} animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal={!dirty && !saving} onRequestClose={requestClose}>
            <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
                <View style={[styles.modal, { backgroundColor: T.page }]}>
                    {/* Header */}
                    <View style={styles.header}>
                        <Pressable onPress={requestClose} disabled={saving} hitSlop={10}>
                            <GlassView glassEffectStyle={glassStyle} isInteractive={!saving} colorScheme={isDark ? "dark" : "light"} style={styles.closeBtn}>
                                <Ionicons name="close" size={18} color={T.text} />
                            </GlassView>
                        </Pressable>

                        <Text style={[typography.headline, { color: T.text }]}>Edit income</Text>

                        <Pressable onPress={handleSave} disabled={busy || isError} style={({ pressed }) => [{ opacity: pressed ? 0.9 : 1 }]}>
                            <GlassView glassEffectStyle={glassStyle} isInteractive={!busy} tintColor={T.accent} colorScheme={isDark ? "dark" : "light"} style={styles.saveBtn}>
                                {saving ? (
                                    <ActivityIndicator color="#fff" size="small" />
                                ) : (
                                    <Text style={[typography.subheadlineEmphasized, { color: "#fff" }]}>Save</Text>
                                )}
                            </GlassView>
                        </Pressable>
                    </View>

                    {isError ? (
                        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 32 }}>
                            <Ionicons name="alert-circle-outline" size={28} color={T.muted} />
                            <Text style={[typography.subheadline, { color: T.muted, textAlign: "center" }]}>
                                Couldn't load this income. Close and try again.
                            </Text>
                        </View>
                    ) : loading ? (
                        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 10 }}>
                            <ActivityIndicator color={T.accent} />
                            <Text style={[typography.footnote, { color: T.muted }]}>Loading income…</Text>
                        </View>
                    ) : (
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
                                    style={[styles.nameInput, local.fullRow, { color: T.text }]}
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
                                <View style={local.switchWrap}>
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
                                <View style={local.typeBlock}>
                                    <Text style={[styles.rowLabel, { color: T.text }]}>Type</Text>
                                    <TypeChips value={form.incomeType} onChange={(t) => set("incomeType", t)} disabled={saving} isDark={isDark} T={T} />
                                </View>
                            </View>
                            <Text style={[typography.footnote, local.footnote, { color: T.muted }]}>
                                {form.kind === "expected"
                                    ? "Money you're planning on. It counts as expected on the dashboard until you add it as received."
                                    : "Money you've already been paid."}
                            </Text>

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

                            {addedBy ? (
                                <Text style={[typography.footnote, { color: T.muted, textAlign: "center", marginTop: 4 }]}>
                                    Added by {addedBy}
                                    {editedBy ? ` · last edited by ${editedBy}` : ""}
                                </Text>
                            ) : null}

                            {error ? (
                                <View style={[styles.card, styles.errorCard, { backgroundColor: T.card, borderColor: T.danger }]}>
                                    <Text style={[typography.subheadlineEmphasized, { color: T.danger }]}>Can’t save</Text>
                                    <Text style={[typography.footnote, { color: T.danger, marginTop: 4 }]}>{error}</Text>
                                </View>
                            ) : null}
                        </ScrollView>
                    )}
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}
