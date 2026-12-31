// src/modules/billing/EditBillingModal.tsx
//
// Edit one repeating bill, in the same grouped layout as Add bill (built from the same pieces):
//   BILL: name, amount, category  ·  REPEATS: how often (fixed), started, next charge, end date
//   WHO PAYS: payer, shared by  ·  STATUS: active  ·  notes
//
// Only what changed is sent for the dates: the server wants a new next charge or end date to be in the
// future, so sending back an unchanged "due today" date would fail the save.
import React, { useMemo, useRef, useState } from "react";
import { confirmSheet } from "@/src/lib/confirmSheet";
import { KeyboardDoneBar } from "@/src/components/KeyboardDoneBar";
import { tapSuccess } from "@/src/lib/haptics";
import { useHeldWhileClosing } from "@/src/lib/useHeldWhileClosing";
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
    Keyboard,
} from "react-native";
import { Ionicons } from "@/src/components/Icon";
import { GlassView } from "../../components/Glass";
import { SheetFormFade, SheetLoadFailed, SheetLoading } from "../../components/SheetLoading";
import { useTheme } from "../../context/ThemeContext";
import { useAuth } from "../../context/AuthContext";
import { useBilling, useUpdateBilling } from "./hooks/useBillingApi";
import { afterSheetGone, isTempId } from "../../lib/optimisticSave";
import { useQueryClient } from "@tanstack/react-query";
import { findRow, type Infinite } from "../../lib/patchInfinite";
import type { BillingRow, FullBilling } from "./api";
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
    prettyDate,
    useTokens,
    ymdFromDate,
    ymdToday,
} from "../cost/AddCostModal";
import { FREQUENCY_OPTIONS, addMonths, billFormStyles as local, money, niceDate, type Frequency } from "./AddBillingModal";
import { cleanAmount } from "../income/AddIncomeModal"; // at most 2 decimals, like the other money fields

/** Its own name, so another sheet closing never takes this one's Done button away */
const DONE_BAR = "done-bar-EditBillingModal";

type Member = { _id: string; name: string; email: string };

type Props = {
    billingId: string | null;
    open: boolean;
    onClose: () => void;
    /** Try again after a failed save: the sheet opens with the changes that were typed */
    draft?: EditBillDraft | null;
    /** The save failed after the sheet closed (it closes at once and saves behind) */
    onSaveFailed?: (failure: EditBillFailure) => void;
};

/** What was in the sheet when Save was tapped */
export type EditBillDraft = { form: BillingForm; shared: boolean };
/** A change the server didn't save (the list has already put the bill back as it was) */
export type EditBillFailure = { id: string; name: string; draft: EditBillDraft; error: unknown };

type BillingForm = {
    name: string;
    amount: string;
    category: string;
    frequency: Frequency;
    startDate: string; // YYYY-MM-DD, fixed
    nextRunAt: string; // YYYY-MM-DD
    hasEnd: boolean;
    endDate: string; // YYYY-MM-DD
    paidBy: string;
    sharedBy: string[];
    notes: string;
    isActive: boolean;
};

type Errors = Partial<Record<"name" | "amount" | "category" | "sharedBy" | "nextRunAt" | "endDate", string>>;

const EMPTY: BillingForm = {
    name: "",
    amount: "",
    category: "",
    frequency: "monthly",
    startDate: "",
    nextRunAt: "",
    hasEnd: false,
    endDate: "",
    paidBy: "",
    sharedBy: [],
    notes: "",
    isActive: true,
};

function ymdOf(iso?: string | null) {
    return iso ? ymdFromDate(new Date(iso)) : "";
}
function tomorrow() {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return ymdFromDate(d);
}
function idOf(v: any): string {
    return typeof v === "string" ? v : v?._id ? String(v._id) : "";
}

function validate(form: BillingForm, initial: BillingForm, solo: boolean): Errors {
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

    const today = ymdToday();
    if (form.nextRunAt !== initial.nextRunAt && form.nextRunAt <= today) e.nextRunAt = "Pick a date after today.";
    const endChanged = form.hasEnd && (!initial.hasEnd || form.endDate !== initial.endDate);
    if (endChanged && form.endDate <= today) e.endDate = "Pick a date after today.";
    else if (form.hasEnd && form.endDate < form.startDate) e.endDate = "The end date is before the start date.";
    else if (form.hasEnd && form.nextRunAt && form.endDate < form.nextRunAt) e.endDate = "The bill ends before its next charge.";
    return e;
}

function summary(form: BillingForm) {
    if (!form.isActive) return "Paused. No new costs are added until you turn it back on.";
    const every = FREQUENCY_OPTIONS.find((o) => o.key === form.frequency)?.every ?? "";
    const next = form.nextRunAt ? `Next charge ${niceDate(form.nextRunAt)}, then ${every}` : `Repeats ${every}`;
    const end = form.hasEnd && form.endDate ? `, until ${niceDate(form.endDate, true)}` : "";
    return `${next}${end}.`;
}

export default function EditBillingModal({ billingId, open, onClose, draft, onSaveFailed }: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const { user } = useAuth();

    const members: Member[] = useMemo(() => ((user as any)?.house?.members ?? []) as Member[], [user]);
    const currentUserId = (user as any)?._id as string | undefined;
    const hasHouse = !!(user as any)?.house;
    /** Anyone but you to pick? Then "Split with housemates" is offered (no house, or alone in one: it's just yours). */
    const canShare = new Set([...members.map((m) => String(m._id)), currentUserId ?? ""]).size > 1;
    const me = currentUserId ?? "";
    /** "Split with housemates": on when the bill has anyone but you on it */
    const [shared, setShared] = useState(false);
    const [initialShared, setInitialShared] = useState(false);
    /** Just yours: the pickers are hidden */
    const solo = !canShare || !shared;

    const { data: cachedBilling, dataUpdatedAt, isError, isFetching, refetch } = useBilling(billingId, open);
    /** When the sheet last opened: a copy of the bill kept from before then may be out of date */
    const openedAt = useRef(0);
    if (open && openedAt.current === 0) openedAt.current = Date.now();
    if (!open && openedAt.current !== 0) openedAt.current = 0;
    const fresh = !!cachedBilling && dataUpdatedAt >= openedAt.current;
    /**
     * The bill as the list already has it: newer servers send every field the form needs (notes included),
     * so the sheet opens filled in instead of "Loading bill…". The full bill, when it comes, only refreshes
     * a form nobody has touched.
     */
    const queryClient = useQueryClient();
    const fromList = React.useMemo(() => {
        if (!open || !billingId) return null;
        for (const [, data] of queryClient.getQueriesData<Infinite<BillingRow>>({ queryKey: ["billings-infinite"] })) {
            const row = findRow(data, billingId)?.row;
            if (row && Array.isArray(row.sharedBy) && row.paidBy && "notes" in row && !isTempId(row._id)) return row as unknown as FullBilling;
        }
        return null;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, billingId]);
    // The server's copy once it has loaded since opening; until then the list's copy, else a kept copy
    const fullBilling = fresh ? cachedBilling : undefined;
    const billing: FullBilling | undefined = fullBilling ?? fromList ?? cachedBilling ?? undefined;
    const filledFrom = useRef<"list" | "full" | null>(null);
    const update = useUpdateBilling();
    // The sheet closes as soon as Save is tapped; the list shows the change while it saves
    const saving = false;

    const [form, setForm] = useState<BillingForm>(EMPTY);
    const [initial, setInitial] = useState<BillingForm>(EMPTY);
    const [notesOpen, setNotesOpen] = useState(false);
    const [showErrors, setShowErrors] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const scrollRef = useRef<ScrollView>(null);
    // Filled from this bill since the sheet opened (so a bill shown last time never flashes)
    const [ready, setReady] = useState(false);
    React.useEffect(() => {
        if (open) {
            setReady(false);
            filledFrom.current = null;
        }
    }, [open, billingId]);

    // Load the bill each time the sheet opens
    React.useEffect(() => {
        if (!open || !billing) return;
        const end = ymdOf(billing.endDate);
        const loaded: BillingForm = {
            name: billing.name ?? "",
            amount: billing.amount != null ? String(Number(billing.amount)) : "",
            category: (billing as any).category ?? "",
            frequency: (billing.frequency as Frequency) ?? "monthly",
            startDate: ymdOf(billing.startDate),
            nextRunAt: ymdOf(billing.nextRunAt),
            hasEnd: !!end,
            endDate: end || addMonths(ymdToday(), 12),
            paidBy: idOf(billing.paidBy) || currentUserId || "",
            sharedBy: (billing.sharedBy ?? []).map(idOf).filter(Boolean),
            notes: billing.notes ?? "",
            isActive: !!billing.isActive,
        };
        const isShared = !(loaded.paidBy === me && loaded.sharedBy.length === 1 && loaded.sharedBy[0] === me);
        const source = fullBilling ? "full" : "list";
        if (filledFrom.current === "list" && source === "full") {
            // Opened from the list's copy; the server's copy is here. Untouched: show it. Being edited: keep it.
            filledFrom.current = "full";
            if (JSON.stringify(loaded) === JSON.stringify(initial)) return;
            const untouched = !draft && JSON.stringify(form) === JSON.stringify(initial) && shared === initialShared;
            setInitial(loaded);
            setInitialShared(isShared);
            if (untouched) {
                setForm(loaded);
                setShared(isShared);
                setNotesOpen(!!loaded.notes);
            }
            return;
        }
        if (filledFrom.current) return;
        filledFrom.current = source;
        // Try again: the bill as saved underneath, with the changes that were typed on top
        setForm(draft?.form ?? loaded);
        setInitial(loaded);
        setShared(draft?.shared ?? isShared);
        setInitialShared(isShared);
        setNotesOpen(!!(draft?.form ?? loaded).notes);
        setShowErrors(false);
        setError(null);
        setReady(true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, billing, draft]);

    function set<K extends keyof BillingForm>(key: K, value: BillingForm[K]) {
        setForm((prev) => ({ ...prev, [key]: value }));
    }

    /** On: back to how it was split, or you paying and everyone sharing. Off: just you. */
    function setSharing(on: boolean) {
        setShared(on);
        setForm((prev) =>
            on
                ? initialShared
                    ? { ...prev, paidBy: initial.paidBy, sharedBy: initial.sharedBy }
                    : { ...prev, paidBy: me, sharedBy: members.map((m) => m._id) }
                : { ...prev, paidBy: me, sharedBy: me ? [me] : [] }
        );
    }

    // Held while the sheet slides away, so it leaves with the form in it rather than empty
    const loaded = useHeldWhileClosing(open, ready && !!billing && !!form.startDate);
    const dirty = JSON.stringify(form) !== JSON.stringify(initial);
    const errors = validate(form, initial, solo);
    const shown: Errors = showErrors ? errors : {};

    const amount = Number(form.amount);
    const perPerson = form.sharedBy.length > 1 && amount > 0 ? amount / form.sharedBy.length : null;
    const frequencyLabel = FREQUENCY_OPTIONS.find((o) => o.key === form.frequency)?.label ?? "";

    function requestClose() {
        if (saving) return;
        if (!dirty) {
            onClose();
            return;
        }
        confirmSheet({ title: "Discard changes?", message: "Your changes to this bill will be lost.", confirmText: "Discard", cancelText: "Keep editing", onConfirm: onClose });
    }

    function handleSave() {
        if (!billingId || !loaded) return;
        setError(null);
        const e = validate(form, initial, solo);
        if (Object.keys(e).length) {
            setShowErrors(true);
            if (e.name || e.amount || e.category) scrollRef.current?.scrollTo({ y: 0, animated: true });
            return;
        }
        if (!dirty) {
            onClose();
            return;
        }

        const payload: Record<string, any> = {
            name: form.name.trim(),
            amount,
            category: form.category,
            notes: form.notes.trim(),
            isActive: form.isActive,
        };
        if (form.nextRunAt !== initial.nextRunAt) payload.nextRunAt = new Date(form.nextRunAt).toISOString();
        if (form.hasEnd && (!initial.hasEnd || form.endDate !== initial.endDate)) payload.endDate = new Date(form.endDate).toISOString();
        if (!form.hasEnd && initial.hasEnd) payload.endDate = null; // end date turned off
        // Not split: just you (also takes a split bill back to being yours)
        if (canShare) {
            payload.paidBy = shared ? form.paidBy : me;
            payload.sharedBy = shared ? form.sharedBy : [me];
        }

        // Closes now: the list shows the change straight away and it saves behind
        const id = billingId;
        const name = form.name.trim();
        const kept: EditBillDraft = { form, shared };
        const closedAt = Date.now();
        update.mutateAsync({ id, name, payload } as any).catch((error) => {
            // Once the sheet has slid away, or it would cover the banner
            afterSheetGone(closedAt, () => onSaveFailed?.({ id, name, draft: kept, error }));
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

                        <Text style={[typography.headline, { color: T.text }]}>Edit bill</Text>

                        <Pressable onPress={handleSave} disabled={saving || !loaded} style={({ pressed }) => [{ opacity: pressed ? 0.9 : loaded ? 1 : 0.5 }]}>
                            <GlassView isInteractive={!saving} tintColor={T.accent} colorScheme={isDark ? "dark" : "light"} style={styles.saveBtn}>
                                {saving ? (
                                    <ActivityIndicator color="#fff" size="small" />
                                ) : (
                                    <Text style={[typography.subheadlineEmphasized, { color: "#fff" }]}>Save</Text>
                                )}
                            </GlassView>
                        </Pressable>
                    </View>

                    {!loaded && isError && !billing ? (
                        <SheetLoadFailed what="bill" onRetry={() => void refetch()} retrying={isFetching} accent={T.accent} textColor={T.muted} />
                    ) : !loaded ? (
                        <SheetLoading label="Loading bill…" color={T.muted} textColor={T.muted} />
                    ) : (
                        <SheetFormFade>
                        <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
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

                            {/* How often (fixed once made), when it started, the next charge, when it ends */}
                            <SectionHeader title="REPEATS" T={T} />
                            <View style={[styles.card, { backgroundColor: T.card }]}>
                                <View style={styles.row}>
                                    <Text style={[styles.rowLabel, { color: T.text }]}>Repeats</Text>
                                    <Text style={[typography.body, { color: T.muted }]}>{frequencyLabel}</Text>
                                </View>
                                <Separator T={T} />
                                <View style={styles.row}>
                                    <Text style={[styles.rowLabel, { color: T.text }]}>{form.startDate <= ymdToday() ? "Started" : "First due"}</Text>
                                    <Text style={[typography.body, { color: T.muted }]}>{prettyDate(form.startDate)}</Text>
                                </View>
                                {form.nextRunAt ? (
                                    <>
                                        <Separator T={T} />
                                        <DateRow
                                            label="Next charge"
                                            valueYmd={form.nextRunAt}
                                            onChangeYmd={(v) => set("nextRunAt", v)}
                                            minimumYmd={tomorrow()}
                                            disabled={saving}
                                            isDark={isDark}
                                            T={T}
                                        />
                                        <FieldError message={shown.nextRunAt} T={T} style={{ paddingTop: 0 }} />
                                    </>
                                ) : null}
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
                                    <DateRow
                                        label="Ends on"
                                        valueYmd={form.endDate}
                                        onChangeYmd={(v) => set("endDate", v)}
                                        minimumYmd={tomorrow()}
                                        disabled={saving}
                                        isDark={isDark}
                                        T={T}
                                    />
                                    <FieldError message={shown.endDate} T={T} style={{ paddingTop: 0 }} />
                                </Expandable>
                            </View>
                            <Text style={[typography.footnote, local.footnote, { color: T.muted }]}>
                                {summary(form)} Moving the next charge skips the charges before it. How often it repeats can't change once it's made.
                            </Text>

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
                                        <ShareHint shared={shared} what="bill" unsharing={initialShared && !shared} T={T} />
                                    )}
                                </>
                            )}

                            {/* On or paused */}
                            <SectionHeader title="STATUS" T={T} />
                            <View style={[styles.card, { backgroundColor: T.card }]}>
                                <View style={styles.row}>
                                    <Text style={[styles.rowLabel, { color: T.text }]}>Active</Text>
                                    <Switch
                                        value={form.isActive}
                                        onValueChange={(v) => set("isActive", v)}
                                        disabled={saving}
                                        trackColor={{ true: T.accent, false: undefined }}
                                    />
                                </View>
                            </View>
                            <Text style={[typography.footnote, local.footnote, { color: T.muted }]}>
                                Turn it off to pause the bill without deleting it.
                            </Text>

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
                                        {form.notes.trim() || notesOpen ? "Notes" : "Add notes"}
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
                        </SheetFormFade>
                    )}
                </View>
            </KeyboardAvoidingView>
            <KeyboardDoneBar id={DONE_BAR} />
        </Modal>
    );
}
