// src/modules/billing/AddBillingModal.tsx
//
// Add a repeating bill, in the same grouped layout as Add Cost / Add Income (built from their pieces):
//   BILL: name, amount, category  ·  REPEATS: how often, first due, end date  ·  WHO PAYS: payer, shared by  ·  notes
import React, { useMemo, useRef, useState } from "react";
import { confirmSheet } from "@/src/lib/confirmSheet";
import { KeyboardDoneBar } from "@/src/components/KeyboardDoneBar";
import { tapSuccess } from "@/src/lib/haptics";
import { FadeSwapText, SlidingSegments } from "../../components/SlidingSegments";
import {
    Modal,
    View,
    Text,
    Pressable,
    ScrollView,
    TextInput,
    Platform,
    KeyboardAvoidingView,
    ActivityIndicator,
    Alert,
    Switch,
    StyleSheet,
    Keyboard,
} from "react-native";
import { Ionicons } from "@/src/components/Icon";
import { GlassView } from "../../components/Glass";
import { useTheme } from "../../context/ThemeContext";
import { useAuth } from "../../context/AuthContext";
import { useAddBilling } from "./hooks/useBillingApi";
import { afterSheetGone, newClientId } from "../../lib/optimisticSave";
import { typography } from "../../theme/typography";
import {
    CategoryPill,
    DateRow,
    Expandable,
    FieldError,
    PaidByRow,
    SectionHeader,
    Separator,
    SharedByRow,
    ShareHint,
    ShareSwitchRow,
    costFormStyles as styles,
    useTokens,
    ymdToday,
    type Tokens,
} from "../cost/AddCostModal";
import { cleanAmount } from "../income/AddIncomeModal"; // at most 2 decimals, like the other money fields

/** Its own name, so another sheet closing never takes this one's Done button away */
const DONE_BAR = "done-bar-AddBillingModal";

type Member = { _id: string; name: string; email: string };

/**
 * Filled in ahead: "Add it as a bill?" from a cost logged every month, or a sentence said to Siri ("Add a bill
 * in OzSave": `heard` is what was said, shown above the form, and whatever wasn't understood is left empty).
 */
export type BillPreset = {
    name: string;
    amount: number | null;
    category: string;
    startDate: string;
    frequency?: Frequency;
    heard?: string;
};

type Props = {
    open: boolean;
    onClose: () => void;
    preset?: BillPreset | null;
    /** Try again after a failed save: opens with what was entered then */
    draft?: AddBillDraft | null;
    /** The save failed after the sheet closed (it closes at once and saves behind) */
    onSaveFailed?: (failure: AddBillFailure) => void;
};

/**
 * Everything in the sheet when Save was tapped: Try again opens the sheet with it. The tag sent with it is
 * kept while nothing changes, so a save that did reach the server isn't added twice.
 */
export type AddBillDraft = { form: BillingForm; shared: boolean; clientId: string; taggedAs: string };

/** A new bill the server didn't save (the list has already taken it out again) */
export type AddBillFailure = { name: string; draft: AddBillDraft; error: unknown };

export type Frequency = "weekly" | "monthly" | "yearly";

export type BillingForm = {
    name: string;
    amount: string;
    category: string;
    frequency: Frequency;
    startDate: string; // YYYY-MM-DD
    hasEnd: boolean;
    endDate: string; // YYYY-MM-DD
    paidBy: string;
    sharedBy: string[];
    notes: string;
};

type Errors = Partial<Record<"name" | "amount" | "category" | "sharedBy" | "endDate", string>>;

export const FREQUENCY_OPTIONS: { key: Frequency; label: string; every: string }[] = [
    { key: "weekly", label: "Weekly", every: "every week" },
    { key: "monthly", label: "Monthly", every: "every month" },
    { key: "yearly", label: "Yearly", every: "every year" },
];

function dateFromYmd(ymd: string) {
    const [y, m, d] = ymd.split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
}
export function niceDate(ymd: string, withYear = false) {
    const d = dateFromYmd(ymd);
    const showYear = withYear || d.getFullYear() !== new Date().getFullYear();
    return d.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", ...(showYear ? { year: "numeric" } : {}) });
}
export function addMonths(ymd: string, n: number) {
    const d = dateFromYmd(ymd);
    d.setMonth(d.getMonth() + n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function money(n: number) {
    return `$${n.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function validateBill(form: {
    name: string;
    amount: string;
    category: string;
    sharedBy: string[];
    startDate: string;
    hasEnd: boolean;
    endDate: string;
}, solo = false): Errors {
    const e: Errors = {};
    const name = form.name.trim();
    if (!name) e.name = "Name is required.";
    else if (name.length < 3) e.name = "Use at least 3 characters.";
    else if (name.length > 20) e.name = "Keep it to 20 characters.";
    const amount = Number(form.amount);
    if (!form.amount) e.amount = "Amount is required.";
    else if (!Number.isFinite(amount) || amount <= 0) e.amount = "Amount must be more than $0.";
    else if (amount > 1_000_000) e.amount = "Amount can be up to $1,000,000.";
    if (!form.category) e.category = "Pick a category.";
    if (!solo && !form.sharedBy.length) e.sharedBy = "Pick at least one person.";
    if (form.hasEnd && form.endDate < form.startDate) e.endDate = "The end date is before the first due date.";
    return e;
}

/** "Weekly / Monthly / Yearly" segments. */
export function FrequencySwitch({
    value,
    onChange,
    disabled,
    isDark,
    T,
}: {
    value: Frequency;
    onChange: (f: Frequency) => void;
    disabled: boolean;
    isDark: boolean;
    T: Tokens;
}) {
    // The highlight slides to the option you tap (the Dashboard's ease), see SlidingSegments
    return (
        <SlidingSegments
            options={FREQUENCY_OPTIONS.map((o) => ({ value: o.key, label: o.label }))}
            value={value}
            onChange={onChange}
            disabled={disabled}
            trackStyle={{ ...local.segment, backgroundColor: isDark ? "rgba(118,118,128,0.24)" : "rgba(118,118,128,0.12)" }}
            thumbStyle={{ ...local.segmentActive, borderRadius: 7, backgroundColor: isDark ? "#636366" : "#FFFFFF" }}
            itemStyle={{ paddingVertical: 7 }}
            labelStyle={(active) => [typography.footnoteEmphasized, { color: T.text, fontWeight: active ? "600" : "400" }]}
        />
    );
}

/** One line under REPEATS that says what will happen, e.g. "Due Fri 12 Dec, then every month until …". */
export function repeatSummary(frequency: Frequency, startDate: string, hasEnd: boolean, endDate: string) {
    const every = FREQUENCY_OPTIONS.find((o) => o.key === frequency)?.every ?? "";
    const start = startDate < ymdToday() ? `Started ${niceDate(startDate)}` : `First due ${niceDate(startDate)}`;
    const end =
        hasEnd && endDate >= startDate
            ? `, until ${dateFromYmd(endDate).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}`
            : "";
    return `${start}, then ${every}${end}.`;
}

export default function AddBillingModal({ open, onClose, preset, draft, onSaveFailed }: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const { user } = useAuth();

    const members: Member[] = useMemo(() => ((user as any)?.house?.members ?? []) as Member[], [user]);
    const currentUserId = (user as any)?._id as string | undefined;
    const hasHouse = !!(user as any)?.house;
    /** Housemates to split with? Then "Split with housemates" is offered. */
    const canShare = members.length > 1;
    /** Off by default: most bills are just yours. On opens "Paid by" and "Shared by". */
    const [shared, setShared] = useState(false);
    /** Just yours: "Who pays" is left out of the request and the server saves it as your own bill. */
    const solo = !canShare || !shared;

    const makeInitial = (): BillingForm => {
        const today = ymdToday();
        return {
            name: preset?.name.slice(0, 20) ?? "",
            amount: preset?.amount != null ? preset.amount.toFixed(2) : "",
            category: preset?.category ?? "",
            frequency: preset?.frequency ?? "monthly",
            startDate: preset?.startDate ?? today,
            hasEnd: false,
            endDate: addMonths(today, 12),
            paidBy: currentUserId ?? "",
            sharedBy: currentUserId ? [currentUserId] : [],
            notes: "",
        };
    };

    const [form, setForm] = useState<BillingForm>(makeInitial);
    const [initialForm, setInitialForm] = useState<BillingForm>(makeInitial);
    const [notesOpen, setNotesOpen] = useState(false);
    const [showErrors, setShowErrors] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const scrollRef = useRef<ScrollView>(null);

    const add = useAddBilling();
    // The sheet closes as soon as Save is tapped; the bill shows in the list while it saves
    const saving = false;

    // Each opening starts clean (or, for Try again, with what was entered)
    React.useEffect(() => {
        if (!open) return;
        const f = makeInitial();
        setForm(draft?.form ?? f);
        setInitialForm(f);
        setShared(draft?.shared ?? false);
        setNotesOpen(!!draft?.form.notes);
        setShowErrors(false);
        setError(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    function set<K extends keyof BillingForm>(key: K, value: BillingForm[K]) {
        setForm((prev) => ({ ...prev, [key]: value }));
    }

    /** Turning the split on starts with you paying and everyone sharing; off goes back to just you. */
    function setSharing(on: boolean) {
        setShared(on);
        const me = currentUserId ?? "";
        setForm((prev) => ({ ...prev, paidBy: me, sharedBy: on ? members.map((m) => m._id) : me ? [me] : [] }));
    }

    const dirty = JSON.stringify(form) !== JSON.stringify(initialForm);
    const errors = validateBill(form, solo);
    const shown: Errors = showErrors ? errors : {};

    const amount = Number(form.amount);
    const perPerson = form.sharedBy.length > 1 && amount > 0 ? amount / form.sharedBy.length : null;

    function requestClose() {
        if (saving) return;
        if (!dirty) {
            onClose();
            return;
        }
        confirmSheet({ title: "Discard this bill?", message: "What you've entered will be lost.", confirmText: "Discard", cancelText: "Keep editing", onConfirm: onClose });
    }

    function handleSave() {
        setError(null);
        const e = validateBill(form, solo);
        if (Object.keys(e).length) {
            setShowErrors(true);
            if (e.name || e.amount || e.category) scrollRef.current?.scrollTo({ y: 0, animated: true });
            return;
        }
        // The phone's tag: kept from a failed try while nothing has changed since
        const taggedAs = JSON.stringify([form, solo]);
        const clientId = draft && draft.taggedAs === taggedAs ? draft.clientId : newClientId();
        const kept: AddBillDraft = { form, shared, clientId, taggedAs };
        const name = form.name.trim();
        // Closes now: the new bill shows in the list straight away and saves behind it
        const closedAt = Date.now();
        add.mutateAsync(
            {
                name,
                amount,
                category: form.category,
                frequency: form.frequency,
                startDate: new Date(form.startDate).toISOString(),
                endDate: form.hasEnd ? new Date(form.endDate).toISOString() : undefined,
                // just yours: left out, the server fills in you
                ...(solo ? {} : { paidBy: form.paidBy || currentUserId, sharedBy: form.sharedBy }),
                notes: form.notes.trim() || undefined,
                clientId,
            } as any
        ).catch((error) => {
            // Once the sheet has slid away, or it would cover the banner
            afterSheetGone(closedAt, () => onSaveFailed?.({ name, draft: kept, error }));
        });
        tapSuccess();
        onClose();
    }

    const billHasError = !!(shown.name || shown.amount || shown.category);

    return (
        <Modal visible={open} animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal={!dirty && !saving} onRequestClose={requestClose}>
            <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
                <View style={[styles.modal, { backgroundColor: T.page }]}>
                    {/* Header */}
                    <View style={styles.header}>
                        <Pressable onPress={requestClose} disabled={saving} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
                            <GlassView isInteractive={!saving} colorScheme={isDark ? "dark" : "light"} style={styles.closeBtn}>
                                <Ionicons name="close" size={18} color={T.text} />
                            </GlassView>
                        </Pressable>

                        <Text style={[typography.headline, { color: T.text }]}>Add bill</Text>

                        <Pressable onPress={handleSave} disabled={saving} style={({ pressed }) => [{ opacity: pressed ? 0.9 : 1 }]}>
                            <GlassView isInteractive={!saving} tintColor={T.accent} colorScheme={isDark ? "dark" : "light"} style={styles.saveBtn}>
                                {saving ? (
                                    <ActivityIndicator color="#fff" size="small" />
                                ) : (
                                    <Text style={[typography.subheadlineEmphasized, { color: "#fff" }]}>Save</Text>
                                )}
                            </GlassView>
                        </Pressable>
                    </View>

                    <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                        {/* Siri: what was heard, so a wrong word is easy to spot */}
                        {preset?.heard ? (
                            <View style={local.heardRow}>
                                <Ionicons name="mic-outline" size={14} color={T.muted} />
                                <Text style={[typography.footnote, { color: T.muted, flex: 1 }]}>
                                    Siri heard “{preset.heard}”. Check it before you save.
                                </Text>
                            </View>
                        ) : null}
                        {/* Name, amount, category */}
                        <SectionHeader title="BILL" T={T} />
                        <View style={[styles.card, { backgroundColor: T.card }, billHasError ? { borderWidth: 1, borderColor: T.dangerSoft } : null]}>
                            <TextInput
                                value={form.name}
                                onChangeText={(v) => set("name", v)}
                                placeholder="Name, like Rent or Netflix"
                                placeholderTextColor={shown.name ? T.danger : T.placeholder}
                                maxLength={20}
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
                                        onChangeText={(v) => set("amount", cleanAmount(v))}
                                        placeholder="0.00"
                                        placeholderTextColor={shown.amount ? T.danger : T.placeholder}
                                        keyboardType="decimal-pad"
                                        inputAccessoryViewID={DONE_BAR}
                                        editable={!saving}
                                        style={[styles.amountInput, { color: T.text }]}
                                    />
                                </View>
                            </View>
                            <FieldError message={shown.amount} T={T} style={{ paddingTop: 0 }} />
                            <Separator T={T} />
                            <View style={styles.row}>
                                <Text style={[styles.rowLabel, { color: shown.category ? T.danger : T.text }]}>Category</Text>
                                <CategoryPill value={form.category} onChange={(v) => set("category", v)} disabled={saving} T={T} />
                            </View>
                            <FieldError message={shown.category} T={T} style={{ paddingTop: 0 }} />
                        </View>

                        {/* How often, when it starts, when it ends */}
                        <SectionHeader title="REPEATS" T={T} />
                        <View style={[styles.card, { backgroundColor: T.card }]}>
                            <View style={local.switchWrap}>
                                <FrequencySwitch value={form.frequency} onChange={(f) => set("frequency", f)} disabled={saving} isDark={isDark} T={T} />
                            </View>
                            <Separator T={T} />
                            <DateRow
                                label={form.startDate < ymdToday() ? "Started" : "First due"}
                                valueYmd={form.startDate}
                                onChangeYmd={(v) => set("startDate", v)}
                                disabled={saving}
                                isDark={isDark}
                                T={T}
                            />
                            <Separator T={T} />
                            <View style={styles.row}>
                                <Text style={[styles.rowLabel, { color: T.text }]}>End date</Text>
                                <Switch
                                    value={form.hasEnd}
                                    onValueChange={(v) => set("hasEnd", v)}
                                    disabled={saving}
                                    trackColor={{ true: T.accent, false: undefined }}
                                />
                            </View>
                            <Expandable open={form.hasEnd}>
                                <Separator T={T} />
                                <DateRow label="Ends on" valueYmd={form.endDate} onChangeYmd={(v) => set("endDate", v)} disabled={saving} isDark={isDark} T={T} />
                                <FieldError message={shown.endDate} T={T} style={{ paddingTop: 0 }} />
                            </Expandable>
                        </View>
                        <FadeSwapText
                            style={[typography.footnote, local.footnote, { color: T.muted }]}
                            text={repeatSummary(form.frequency, form.startDate, form.hasEnd, form.endDate)}
                        />

                        {/* Who pays it and who shares it: just yours unless "Split with housemates" is on */}
                        {!canShare ? (
                            <View style={styles.soloHint}>
                                <Ionicons name="person-outline" size={14} color={T.muted} />
                                <Text style={[typography.footnote, { color: T.muted, flex: 1 }]}>
                                    {hasHouse
                                        ? "This bill is just yours. To split bills, share your house code from Profile."
                                        : "This bill is just yours. To split bills with others, join or create a house in Profile."}
                                </Text>
                            </View>
                        ) : (
                            <>
                                <SectionHeader title="WHO PAYS" T={T} />
                                <View style={[styles.card, { backgroundColor: T.card }, shown.sharedBy ? { borderWidth: 1, borderColor: T.dangerSoft } : null]}>
                                    <ShareSwitchRow value={shared} onChange={setSharing} disabled={saving} T={T} />
                                    <Expandable open={shared}>
                                        <Separator T={T} />
                                        <PaidByRow members={members} paidBy={form.paidBy} onPaidBy={(id) => set("paidBy", id)} disabled={saving} T={T} />
                                        <Separator T={T} />
                                        <SharedByRow
                                            members={members}
                                            sharedBy={form.sharedBy}
                                            onToggle={(id) =>
                                                set("sharedBy", form.sharedBy.includes(id) ? form.sharedBy.filter((x) => x !== id) : [...form.sharedBy, id])
                                            }
                                            onEveryone={() => set("sharedBy", members.map((m) => m._id))}
                                            error={shown.sharedBy}
                                            disabled={saving}
                                            T={T}
                                        />
                                    </Expandable>
                                </View>
                                {shared && perPerson != null ? (
                                    <Text style={[typography.footnote, local.footnote, { color: T.muted }]}>
                                        {money(perPerson)} each, split {form.sharedBy.length} ways.
                                    </Text>
                                ) : (
                                    <ShareHint shared={shared} what="bill" unsharing={false} T={T} />
                                )}
                            </>
                        )}

                        {/* Notes, tucked away until wanted */}
                        <View style={[styles.card, { backgroundColor: T.card }]}>
                            <Pressable
                                disabled={saving}
                                onPress={() => {
                                    if (notesOpen) Keyboard.dismiss();
                                    setNotesOpen((v) => !v);
                                }}
                                style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
                                accessibilityRole="button"
                                accessibilityState={{ expanded: notesOpen }}
                            >
                                <Text style={[typography.body, { color: T.accent, flex: 1 }]}>
                                    {form.notes.trim() && !notesOpen ? "Notes" : "Add notes"}
                                </Text>
                                <Ionicons name={notesOpen ? "chevron-up" : "chevron-down"} size={16} color={T.placeholder} />
                            </Pressable>
                            <Expandable open={notesOpen}>
                                <Separator T={T} />
                                <TextInput
                                    value={form.notes}
                                    onChangeText={(v) => set("notes", v)}
                                    maxLength={500}
                                    placeholder="Like the account number or who to call"
                                    placeholderTextColor={T.placeholder}
                                    multiline
                                    editable={!saving}
                                    style={[styles.notesInput, { color: T.text }]}
                                />
                            </Expandable>
                        </View>

                        {error ? (
                            <View style={[styles.card, styles.errorCard, { backgroundColor: T.card, borderColor: T.danger }]}>
                                <Text style={[typography.subheadlineEmphasized, { color: T.danger }]}>Can’t save</Text>
                                <Text style={[typography.footnote, { color: T.danger, marginTop: 4 }]}>{error}</Text>
                            </View>
                        ) : null}
                    </ScrollView>
                </View>
            </KeyboardAvoidingView>
            <KeyboardDoneBar id={DONE_BAR} />
        </Modal>
    );
}

export const billFormStyles = StyleSheet.create({
    fullRow: { paddingHorizontal: 16 },
    switchWrap: { paddingHorizontal: 16, paddingVertical: 10 },
    heardRow: { flexDirection: "row", alignItems: "flex-start", gap: 6, paddingHorizontal: 16, paddingBottom: 8 },
    footnote: { paddingHorizontal: 16, marginTop: -6 },
    segment: { flexDirection: "row", borderRadius: 9, padding: 2 },
    segmentItem: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 7, borderRadius: 7 },
    segmentActive: {
        shadowColor: "#000",
        shadowOpacity: 0.12,
        shadowRadius: 4,
        shadowOffset: { width: 0, height: 1 },
        elevation: 2,
    },
});
const local = billFormStyles;
