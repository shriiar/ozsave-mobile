// src/modules/cost/EditCostModal.tsx
//
// Edit one cost, in the same iOS "grouped" layout as AddCostModal (and built from its pieces):
//   DETAILS: Date, Paid by   ·   ITEM: name + amount, Shared by, Category, notes
import React, { useMemo, useRef, useState } from "react";
import { confirmSheet } from "@/src/lib/confirmSheet";
import { KeyboardDoneBar } from "@/src/components/KeyboardDoneBar";
import { tapSuccess } from "@/src/lib/haptics";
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
} from "react-native";
import { Ionicons } from "@/src/components/Icon";
import { GlassView } from "../../components/Glass";
import { SheetFormFade, SheetLoadFailed, SheetLoading } from "../../components/SheetLoading";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useTheme } from "../../context/ThemeContext";
import { useAuth } from "../../context/AuthContext";
import { CostApi, CostRow, FullCost } from "./api";
import { fullCostFromRow, type KnownPerson } from "./optimistic";
import { findRow, type Infinite } from "../../lib/patchInfinite";
import { useUpdateCost } from "./hooks/useCostApi";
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
    ymdFromDate,
    ymdToday,
} from "./AddCostModal";
import { cleanAmount } from "../income/AddIncomeModal"; // at most 2 decimals, like the other money fields

/** How long the sheet takes to slide away after Save (a failed save's banner waits for it) */
const SHEET_GONE_MS = 450;

/** Its own name, so another sheet closing never takes this one's Done button away */
const DONE_BAR = "done-bar-EditCostModal";

type Member = { _id: string; name: string; email: string; left?: boolean };

type FormState = {
    name: string;
    amount: string;
    category: string;
    paidBy: string;
    sharedBy: string[];
    date: string; // YYYY-MM-DD
    notes: string;
};

type Errors = { paidBy?: string; name?: string; amount?: string; category?: string; sharedBy?: string };

/** What was typed in the sheet, kept when a save fails so "Try again" opens it just as it was */
export type EditCostDraft = { form: FormState; shared: boolean };

/** A save that couldn't be done on the server (the row has already gone back to how it was) */
export type EditCostFailure = { id: string; name: string; draft: EditCostDraft; error: unknown };

type Props = {
    open: boolean;
    costId: string | null;
    /** Open with these changes already made (Try again after a failed save) */
    draft?: EditCostDraft | null;
    onClose: () => void;
    /** The save failed after the sheet closed: the caller shows the banner with Try again */
    onSaveFailed?: (failure: EditCostFailure) => void;
};

function firstName(name?: string) {
    return (name ?? "").trim().split(/\s+/)[0] || "Someone";
}

/** solo: nobody to split with, so who paid and who shares aren't asked (they're you). */
function validate(form: FormState, solo = false): Errors {
    const e: Errors = {};
    if (!solo && !form.paidBy) e.paidBy = "Choose who paid.";
    const name = form.name.trim();
    if (!name) e.name = "Name is required.";
    else if (name.length < 3) e.name = "Name needs at least 3 characters.";
    else if (name.length > 20) e.name = "Name must be 20 characters or less.";
    if (!form.amount) e.amount = "Amount is required.";
    else if (!(Number(form.amount) > 0)) e.amount = "Amount must be more than $0.";
    else if (Number(form.amount) > 1_000_000) e.amount = "Amount can be up to $1,000,000.";
    if (!form.category) e.category = "Choose a category.";
    if (!solo && !form.sharedBy.length) e.sharedBy = "Choose at least 1 person.";
    return e;
}

export default function EditCostModal({ open, costId, draft, onClose, onSaveFailed }: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const { user } = useAuth();

    const members: Member[] = useMemo(() => ((user as any)?.house?.members ?? []) as Member[], [user]);
    const currentUserId = (user as any)?._id as string | undefined;
    const hasHouse = !!(user as any)?.house;

    const update = useUpdateCost();
    // Saves happen behind the closed sheet (the list shows the change at once), so the sheet never waits
    const saving = false;

    const emptyForm: FormState = useMemo(
        () => ({
            name: "",
            amount: "",
            category: "",
            paidBy: currentUserId ?? "",
            sharedBy: currentUserId ? [currentUserId] : [],
            date: ymdToday(),
            notes: "",
        }),
        [currentUserId]
    );

    const [form, setForm] = useState<FormState>(emptyForm);
    const [initialForm, setInitialForm] = useState<FormState>(emptyForm);
    const [notesOpen, setNotesOpen] = useState(false);
    /** "Split with housemates": on when the cost has anyone but you on it */
    const [shared, setShared] = useState(false);
    const [initialShared, setInitialShared] = useState(false);
    /** Field errors stay hidden until the first Save press, then update live as fields are fixed. */
    const [showErrors, setShowErrors] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const scrollRef = useRef<ScrollView>(null);

    const dirty = JSON.stringify(form) !== JSON.stringify(initialForm);

    // Fetch the full cost only while the sheet is open
    const { data: fullCost, isLoading, isError, isFetching, refetch } = useQuery({
        queryKey: ["cost", costId],
        enabled: open && !!costId,
        queryFn: async () => {
            if (!costId) throw new Error("Missing costId");
            return CostApi.getSingleCost(costId);
        },
        staleTime: 0,
        gcTime: 0,
    });
    /**
     * The cost as the list already has it: newer servers put the split and notes on list rows, so the sheet
     * opens filled in straight away instead of "Loading cost…". Not when someone on it has left (the phone
     * doesn't know their name) or it's locked: then it waits for the full cost as before.
     */
    const queryClient = useQueryClient();
    const fromList = useMemo(() => {
        if (!open || !costId) return null;
        const me = (user as any)?._id ? [{ _id: String((user as any)._id), name: String((user as any).name ?? ""), email: String((user as any).email ?? "") }] : [];
        const people: KnownPerson[] = [...members, ...me];
        for (const [, data] of queryClient.getQueriesData<Infinite<CostRow>>({ queryKey: ["costs-infinite"] })) {
            const hit = findRow(data, costId);
            if (hit) return fullCostFromRow(hit.row as any, people) as FullCost | null;
        }
        return null;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, costId]);
    // What the sheet shows: the full cost once it's here, else the list's copy
    const cost: FullCost | undefined = fullCost ?? fromList ?? undefined;
    // Ready once the form has been filled from this cost (not just when the cost arrives: for one frame
    // in between, the form would still be empty)
    const [ready, setReady] = useState(false);
    const loading = !ready || (isLoading && !fromList);
    /** Couldn't load it and there's nothing to fill the form from (e.g. no internet) */
    const loadFailed = isError && !cost;
    /** Filled from the list's copy: the full cost, when it comes, only updates a form nobody has touched */
    const filledFrom = useRef<"list" | "full" | null>(null);

    // Opening: clear the last cost straight away so it never flashes
    React.useEffect(() => {
        if (!open) return;
        filledFrom.current = null;
        setReady(false);
        setError(null);
        setShowErrors(false);
        setNotesOpen(false);
        setForm(emptyForm);
        setInitialForm(emptyForm);
        setShared(false);
        setInitialShared(false);
    }, [open, emptyForm]);

    // The cost arrived: fill the form once
    React.useEffect(() => {
        if (!open || !cost) return;
        const c: FullCost = cost;
        const loaded: FormState = {
            name: c.name ?? "",
            amount: c.amount != null ? Number(c.amount).toFixed(2) : "",
            category: c.category ?? "",
            paidBy: c.paidBy?._id ?? currentUserId ?? "",
            sharedBy: (c.sharedBy ?? []).map((m) => m._id),
            date: c.date ? ymdFromDate(new Date(c.date)) : ymdToday(),
            notes: c.notes ?? "",
        };
        const isShared = !(loaded.paidBy === currentUserId && loaded.sharedBy.length === 1 && loaded.sharedBy[0] === currentUserId);
        const source = fullCost ? "full" : "list";
        if (filledFrom.current === "list" && source === "full") {
            // The full cost arrived after the sheet opened from the list's copy. Untouched: show the server's
            // copy (normally the same). Already being edited: keep what's typed, just compare against it.
            filledFrom.current = "full";
            if (JSON.stringify(loaded) === JSON.stringify(initialForm)) return;
            setInitialForm(loaded);
            setInitialShared(isShared);
            if (!draft && JSON.stringify(form) === JSON.stringify(initialForm)) {
                setForm(loaded);
                setShared(isShared);
                setNotesOpen(!!loaded.notes.trim());
            }
            return;
        }
        if (filledFrom.current) return;
        filledFrom.current = source;
        // Try again after a failed save: the changes you'd made, over the cost as it is now
        const start = draft?.form ?? loaded;
        setForm(start);
        setInitialForm(loaded);
        setShared(draft ? draft.shared : isShared);
        setInitialShared(isShared);
        setNotesOpen(!!start.notes.trim()); // existing notes start open, so they aren't hidden
        setError(null);
        setReady(true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, cost, currentUserId, draft]);

    // People on this cost who've left the house. They stay on it (shown as "Ben (left)"), and because they
    // can't settle up any more, the server won't let the amount, payer or split change; the form matches.
    // A cost from a house you've left: everyone on it is shown by name, and only the details can change
    const pastHouse = !!(cost as any)?.pastHouse;
    const pastHouseName: string = (cost as any)?.pastHouseName || "a house";
    const pastPeople: Member[] = useMemo(() => {
        if (!cost || !pastHouse) return [];
        const people = [cost.paidBy, ...(cost.sharedBy ?? [])].filter(Boolean) as any[];
        const seen = new Set<string>();
        return people
            .filter((p) => !seen.has(String(p._id)) && seen.add(String(p._id)))
            .map((p) => ({ _id: String(p._id), name: p.name ?? "Former member", email: p.email ?? "" }));
    }, [cost, pastHouse]);

    const former: Member[] = useMemo(() => {
        if (!cost || pastHouse) return [];
        const inHouse = new Set(members.map((m) => String(m._id)));
        const people = [cost.paidBy, ...(cost.sharedBy ?? [])].filter(Boolean) as any[];
        const seen = new Set<string>();
        return people
            // (never you: with no house you aren't "in" one, but it's still your cost)
            .filter((p) => String(p._id) !== currentUserId && !inHouse.has(String(p._id)) && !seen.has(String(p._id)) && seen.add(String(p._id)))
            .map((p) => ({ _id: String(p._id), name: p.name ?? "Former member", email: p.email ?? "", left: true }));
    }, [cost, members, currentUserId, pastHouse]);
    const chipMembers = useMemo(() => (pastHouse ? pastPeople : [...members, ...former]), [pastHouse, pastPeople, members, former]);
    const moneyLocked = pastHouse || former.length > 0;
    // Anyone but you to pick? Then "Split with housemates" is offered (no house, or alone in one: it's just yours)
    const canShare = new Set([...chipMembers.map((m) => String(m._id)), currentUserId ?? ""]).size > 1;
    // Just yours: the pickers are hidden
    const solo = !canShare || !shared;
    const me = currentUserId ?? "";

    /** On: back to how it was split, or you paying and everyone sharing. Off: just you. */
    function setSharing(on: boolean) {
        setShared(on);
        setForm((prev) =>
            on
                ? initialShared
                    ? { ...prev, paidBy: initialForm.paidBy, sharedBy: initialForm.sharedBy }
                    : { ...prev, paidBy: me, sharedBy: members.map((m) => m._id) }
                : { ...prev, paidBy: me, sharedBy: me ? [me] : [] }
        );
    }
    const formerNames = former.map((m) => (m.name || "").split(" ")[0]).join(" and ");

    function set<K extends keyof FormState>(field: K, value: FormState[K]) {
        setForm((prev) => ({ ...prev, [field]: value }));
    }

    function toggleShared(memberId: string) {
        setForm((prev) => {
            const has = prev.sharedBy.includes(memberId);
            return { ...prev, sharedBy: has ? prev.sharedBy.filter((id) => id !== memberId) : [...prev.sharedBy, memberId] };
        });
    }

    const errors = validate(form, solo);
    const shown: Errors = showErrors ? errors : {};

    /** X button, swipe down (when changed) and Android back all come through here. */
    function requestClose() {
        if (saving) return;
        if (!dirty) {
            onClose();
            return;
        }
        confirmSheet({ title: "Discard changes?", message: "Your changes to this cost will be lost.", confirmText: "Discard", cancelText: "Keep editing", onConfirm: onClose });
    }

    function handleSave() {
        if (!costId || loading) return;
        setError(null);
        if (!dirty) {
            onClose(); // nothing changed, nothing to send
            return;
        }
        const e = validate(form, solo);
        if (Object.keys(e).length) {
            setShowErrors(true);
            if (e.paidBy || e.sharedBy) scrollRef.current?.scrollTo({ y: 0, animated: true });
            return;
        }
        const id = costId;
        const kept: EditCostDraft = { form, shared };
        const name = form.name.trim();
        // The list shows the change straight away and the server saves behind it; one promise per save,
        // so a quick second edit never loses track of the first
        update.mutateAsync(
            {
                id,
                name,
                payload: {
                    name: form.name.trim(),
                    amount: Number(form.amount),
                    category: form.category,
                    // Not split: just you (also takes a split cost back to being yours)
                    ...(!canShare ? {} : shared ? { paidBy: form.paidBy, sharedBy: form.sharedBy } : { paidBy: me, sharedBy: [me] }),
                    date: new Date(form.date).toISOString(),
                    notes: form.notes.trim() || undefined,
                },
            } as any
        ).catch((error: unknown) => {
            // Not before the sheet has slid away, or it would cover the banner
            const wait = Math.max(0, SHEET_GONE_MS - (Date.now() - closedAt));
            setTimeout(() => onSaveFailed?.({ id, name, draft: kept, error }), wait);
        });
        const closedAt = Date.now();
        tapSuccess();
        onClose();
    }

    const itemHasError = !!(shown.name || shown.amount || shown.category);
    const busy = saving || loading;

    // "Added by Nav · edited by Omar" under the form
    const addedBy = cost?.addedBy?.name ? firstName(cost.addedBy.name) : null;
    const editedBy =
        cost?.updatedBy?.name && cost.updatedBy._id !== cost.addedBy?._id ? firstName(cost.updatedBy.name) : null;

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
                        <Pressable onPress={requestClose} disabled={saving} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
                            <GlassView isInteractive={!saving} colorScheme={isDark ? "dark" : "light"} style={styles.closeBtn}>
                                <Ionicons name="close" size={18} color={T.text} />
                            </GlassView>
                        </Pressable>

                        <Text style={[typography.headline, { color: T.text }]}>Edit cost</Text>

                        <Pressable onPress={handleSave} disabled={busy} style={({ pressed }) => [{ opacity: pressed ? 0.9 : 1 }]}>
                            <GlassView
                                isInteractive={!busy}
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

                    {loadFailed ? (
                        <SheetLoadFailed what="cost" onRetry={() => void refetch()} retrying={isFetching} accent={T.accent} textColor={T.muted} />
                    ) : loading ? (
                        <SheetLoading label="Loading cost…" color={T.accent} textColor={T.muted} />
                    ) : (
                        <SheetFormFade>
                        <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                            {/* Details */}
                            <SectionHeader title="DETAILS" T={T} />
                            <View style={[styles.card, { backgroundColor: T.card }]}>
                                <DateRow valueYmd={form.date} onChangeYmd={(v) => set("date", v)} disabled={saving} isDark={isDark} T={T} />
                            </View>

                            {/* Who pays and who shares: just yours unless "Split with housemates" is on */}
                            {canShare ? (
                                <>
                                    <SectionHeader title="WHO PAYS" T={T} />
                                    <View
                                        style={[
                                            styles.card,
                                            { backgroundColor: T.card },
                                            shown.paidBy || shown.sharedBy ? { borderWidth: 1, borderColor: T.dangerSoft } : null,
                                        ]}
                                    >
                                        <ShareSwitchRow value={shared} onChange={setSharing} disabled={saving || moneyLocked} T={T} />
                                        <Expandable open={shared}>
                                            <Separator T={T} />
                                            <PaidByRow
                                                members={chipMembers}
                                                paidBy={form.paidBy}
                                                onPaidBy={(id) => set("paidBy", id)}
                                                error={shown.paidBy}
                                                disabled={saving || moneyLocked}
                                                T={T}
                                            />
                                            <Separator T={T} />
                                            <SharedByRow
                                                members={chipMembers}
                                                sharedBy={form.sharedBy}
                                                onToggle={toggleShared}
                                                onEveryone={() => set("sharedBy", members.map((m) => m._id))}
                                                error={shown.sharedBy}
                                                disabled={saving || moneyLocked}
                                                T={T}
                                            />
                                        </Expandable>
                                    </View>
                                    {moneyLocked ? null : <ShareHint shared={shared} what="cost" unsharing={initialShared && !shared} T={T} />}
                                </>
                            ) : (
                                <View style={styles.soloHint}>
                                    <Ionicons name="person-outline" size={14} color={T.muted} />
                                    <Text style={[typography.footnote, { color: T.muted, flex: 1 }]}>
                                        {hasHouse
                                            ? "This cost is just yours. To split costs, share your house code from Profile."
                                            : "This cost is just yours. To split costs with others, join or create a house in Profile."}
                                    </Text>
                                </View>
                            )}

                            {/* The item */}
                            <SectionHeader title="ITEM" T={T} />
                            <View style={[styles.card, { backgroundColor: T.card }, itemHasError ? { borderWidth: 1, borderColor: T.dangerSoft } : null]}>
                                {/* Name + amount */}
                                <View style={styles.itemTop}>
                                    <TextInput
                                        value={form.name}
                                        onChangeText={(v) => set("name", v)}
                                        placeholder="What was it?"
                                        placeholderTextColor={shown.name ? T.danger : T.placeholder}
                                        maxLength={20}
                                        editable={!saving}
                                        style={[styles.nameInput, { color: T.text }]}
                                    />
                                    <View style={styles.amountWrap}>
                                        <Text style={[typography.body, { color: shown.amount ? T.danger : form.amount ? T.text : T.placeholder }]}>$</Text>
                                        <TextInput
                                            value={form.amount}
                                            onChangeText={(v) => set("amount", cleanAmount(v))}
                                            placeholder="0.00"
                                            placeholderTextColor={shown.amount ? T.danger : T.placeholder}
                                            keyboardType="decimal-pad"
                                            inputAccessoryViewID={DONE_BAR}
                                            editable={!saving && !moneyLocked}
                                            style={[styles.amountInput, { color: moneyLocked ? T.muted : T.text }]}
                                        />
                                    </View>
                                </View>
                                {shown.name || shown.amount ? (
                                    <View style={{ paddingBottom: 10 }}>
                                        <FieldError message={shown.name} T={T} style={{ paddingTop: 0, paddingBottom: 0 }} />
                                        <FieldError message={shown.amount} T={T} style={{ paddingTop: 4, paddingBottom: 0 }} />
                                    </View>
                                ) : null}
                                <Separator T={T} />

                                {/* Category + notes toggle */}
                                <View style={styles.itemBottom}>
                                    <CategoryPill value={form.category} onChange={(v) => set("category", v)} disabled={saving} T={T} />
                                    <View style={{ flex: 1 }} />
                                    <Pressable
                                        disabled={saving}
                                        onPress={() => {
                                            if (notesOpen) Keyboard.dismiss(); // don't leave the keyboard up for a hidden notes field
                                            setNotesOpen((v) => !v);
                                        }}
                                        hitSlop={8}
                                        style={styles.iconBtn}
                                    >
                                        <Ionicons name={notesOpen ? "chevron-up" : "ellipsis-horizontal"} size={18} color={T.muted} />
                                    </Pressable>
                                </View>
                                <FieldError message={shown.category} T={T} style={{ paddingTop: 0 }} />

                                {/* Notes */}
                                <Expandable open={notesOpen}>
                                    <Separator T={T} />
                                    <TextInput
                                        value={form.notes}
                                        onChangeText={(v) => set("notes", v)}
                                        maxLength={500}
                                        placeholder="Notes (optional)"
                                        placeholderTextColor={T.placeholder}
                                        multiline
                                        editable={!saving}
                                        style={[styles.notesInput, { color: T.text }]}
                                    />
                                </Expandable>
                            </View>

                            {moneyLocked ? (
                                <Text style={[typography.footnote, { color: T.muted, paddingHorizontal: 16, marginTop: 10, textAlign: "center" }]}>
                                    {pastHouse
                                        ? `This cost is from ${pastHouseName}, which you've left. The amount and who paid or shared can't change, and it can't be deleted. You can still edit the name, category, date and notes.`
                                        : `${formerNames} ${former.length === 1 ? "has" : "have"} left the house, so the amount and who paid or shared can't change any more. You can still edit the name, category, date and notes.`}
                                </Text>
                            ) : null}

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
                        </SheetFormFade>
                    )}
                </View>
            </KeyboardAvoidingView>
            <KeyboardDoneBar id={DONE_BAR} />
        </Modal>
    );
}
