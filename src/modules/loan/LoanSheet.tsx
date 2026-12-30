// src/modules/loan/LoanSheet.tsx
// One loan, opened from its row on the Balances card. The same sheet for both people:
//   the lender  - Change / Cancel before it's confirmed; Accept or Reject a payback; "Cara paid me back"
//                 (counts at once); Remove a payback entered by mistake; Forget the rest.
//   the borrower - Yes / Not right before it's confirmed; "I paid Ava back" (Ava accepts it);
//                 Cancel a payback Ava hasn't accepted. One waiting payback at a time.
// Nothing here changes the house balance, spending or goals.
import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import Toast from "react-native-toast-message";
import { KeyboardDoneBar } from "@/src/components/KeyboardDoneBar";
import { Ionicons } from "@/src/components/Icon";
import { confirmSheet } from "@/src/lib/confirmSheet";
import { tapSuccess } from "@/src/lib/haptics";
import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { SectionHeader, Separator, costFormStyles as styles, useTokens, type Tokens } from "../cost/AddCostModal";
import { SheetHeader, cleanAmount } from "../income/AddIncomeModal";
import { useHeldWhileClosing } from "../../lib/useHeldWhileClosing";
import { createToastConfig } from "@/src/components/toastConfig";
import { useLoanAction } from "./hooks";
import type { Loan, Payback } from "./api";
import { firstName, money, moneyShort, shortDate, waitingPayback } from "./format";
import { LendMoneyModal } from "./LendMoneyModal";

const DONE_BAR = "done-bar-LoanSheet";

type Member = { _id: string; name: string };

export function LoanSheet({ loan: live, housemates, onClose }: { loan: Loan | null; housemates: Member[]; onClose: () => void }) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const open = !!live;
    // Keeps showing the loan while the sheet slides away (it may have just been cancelled)
    const loan = useHeldWhileClosing(open, live);
    const action = useLoanAction();
    const [busy, setBusy] = useState<string | null>(null);
    const [paying, setPaying] = useState(false);
    const [amount, setAmount] = useState("");
    const [note, setNote] = useState("");
    const [payError, setPayError] = useState<string | null>(null);
    const [editOpen, setEditOpen] = useState(false);

    useEffect(() => {
        if (open) {
            setPaying(false);
            setPayError(null);
        }
    }, [open, live?._id]);

    const wp = useMemo(() => (loan ? waitingPayback(loan) : null), [loan]);

    if (!loan) return null;

    const lending = loan.role === "lender";
    const who = firstName(loan.other.name);
    const isActive = loan.status === "active";
    const parsed = Number(amount);

    async function act(key: string, run: () => Promise<unknown>, done?: { text1: string; text2?: string }) {
        setBusy(key);
        try {
            await run();
            if (done) {
                tapSuccess();
                Toast.show({ type: "success", ...done, position: "top", visibilityTime: 3000, onPress: () => Toast.hide() });
            }
            return true;
        } catch (e: any) {
            Toast.show({ type: "error", text1: "Couldn't do that", text2: e?.message, position: "top", onPress: () => Toast.hide() });
            return false;
        } finally {
            setBusy(null);
        }
    }

    const l = loan;

    function startPaying() {
        setAmount(l.left.toFixed(2));
        setNote("");
        setPayError(null);
        setPaying(true);
    }

    async function sendPayback() {
        if (!Number.isFinite(parsed) || parsed <= 0) return setPayError("Enter an amount greater than $0.");
        const cents = Math.round(parsed * 100);
        if (cents > l.leftCents) return setPayError(`That's more than what's left (${money(l.left)}).`);
        const amt = cents / 100;
        setBusy("pay");
        try {
            if (lending) await action.mutateAsync({ kind: "received", id: l._id, payload: { amount: amt, notes: note.trim() || undefined } });
            else await action.mutateAsync({ kind: "askPayback", id: l._id, payload: { amount: amt, notes: note.trim() || undefined } });
            tapSuccess();
            Toast.show({
                type: "success",
                text1: lending ? (cents === l.leftCents ? `${who} has paid you back in full` : `${money(amt)} from ${who} saved`) : `Sent to ${who}`,
                text2: lending ? undefined : `It counts once ${who} accepts ${money(amt)}.`,
                position: "top",
                visibilityTime: 3000,
                onPress: () => Toast.hide(),
            });
            setPaying(false);
        } catch (e: any) {
            setPayError(e?.message || "Couldn't save that. Try again.");
        } finally {
            setBusy(null);
        }
    }

    function acceptPayback(p: Payback) {
        Alert.alert(`Did you get ${money(p.amount)} from ${who}?`, "Only accept once the money has reached you.", [
            { text: "Not yet", style: "cancel" },
            { text: "Accept", onPress: () => act("accept", () => action.mutateAsync({ kind: "acceptPayback", id: l._id, paybackId: p._id }), { text1: `Accepted ${money(p.amount)} from ${who}` }) },
        ]);
    }

    function rejectPayback(p: Payback) {
        act("reject", () => action.mutateAsync({ kind: "rejectPayback", id: l._id, paybackId: p._id }), { text1: `Rejected ${who}'s ${money(p.amount)}`, text2: `${who} can send it again.` });
    }

    function removePayback(p: Payback) {
        confirmSheet({
            title: `Remove this ${money(p.amount)} payback?`,
            message: `${who} will owe you ${money(l.left + p.amount)} again.`,
            confirmText: "Remove",
            onConfirm: () => act(`remove-${p._id}`, () => action.mutateAsync({ kind: "removePayback", id: l._id, paybackId: p._id }), { text1: "Payback removed" }),
        });
    }

    function cancelPayback(p: Payback) {
        act(`cancel-${p._id}`, () => action.mutateAsync({ kind: "cancelPayback", id: l._id, paybackId: p._id }), { text1: "Payback cancelled" });
    }

    function forgive() {
        confirmSheet({
            title: `Forget the last ${money(l.left)}?`,
            message: `${who} won't owe you anything more on this loan. This can't be undone.`,
            confirmText: "Forget the rest",
            onConfirm: () => act("forgive", () => action.mutateAsync({ kind: "forgive", id: l._id }), { text1: `${who} doesn't owe you any more` }),
        });
    }

    function cancelLoan() {
        confirmSheet({
            title: "Cancel this loan?",
            message: l.status === "waiting" ? `${who} won't be asked to confirm it.` : undefined,
            confirmText: "Cancel loan",
            cancelText: "Keep it",
            onConfirm: () => act("cancelLoan", () => action.mutateAsync({ kind: "cancel", id: l._id }), { text1: "Loan cancelled" }),
        });
    }

    function answer(yes: boolean) {
        const run = () => act(yes ? "confirm" : "decline", () => action.mutateAsync({ kind: yes ? "confirm" : "decline", id: l._id }), yes ? { text1: `You owe ${who} ${money(l.amount)}` } : { text1: `Sent back to ${who}` });
        if (yes) return run();
        Alert.alert(`Tell ${who} it's not right?`, `${who} can change it and send it again, or cancel it.`, [
            { text: "Back", style: "cancel" },
            { text: "Not right", style: "destructive", onPress: run },
        ]);
    }

    // The big figure: what's left while it's open, else the amount lent
    const heroLabel = (() => {
        if (l.status === "repaid") return "Paid back in full";
        if (l.status === "forgiven") return lending ? `You let the last ${moneyShort(l.forgiven)} go` : `${who} let the last ${moneyShort(l.forgiven)} go`;
        if (l.status === "active") return lending ? `${who} owes you` : `You owe ${who}`;
        return lending ? `You lent ${who}` : `${who} says they lent you`;
    })();
    const heroValue = l.status === "active" ? l.left : l.amount;
    const heroColor = l.status === "active" ? (lending ? T.accent : T.danger) : T.text;
    const lentLine = [l.note ? `“${l.note}”` : null, `${lending ? "lent" : "borrowed"} ${shortDate(l.createdAt)}`].filter(Boolean).join(" · ");
    const showBar = l.status === "active" || l.status === "repaid" || l.status === "forgiven";
    const share = l.amountCents > 0 ? Math.min(1, (l.paidCents + l.forgivenCents) / l.amountCents) : 0;
    const list = l.paybacks.filter((p) => p.status !== "waiting");
    const green = isDark ? "#30D158" : "#248A3D";

    return (
        <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
            <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
                <View style={[styles.modal, { backgroundColor: T.page }]}>
                    <SheetHeader title={lending ? `Loan to ${who}` : `Loan from ${who}`} onClose={onClose} saving={false} isDark={isDark} T={T} />
                    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                        {/* What's left */}
                        <View style={[styles.card, local.hero, { backgroundColor: T.card }]}>
                            <Text style={[typography.footnote, { color: T.muted }]}>{heroLabel}</Text>
                            <Text style={[local.heroValue, { color: l.status === "active" && lending ? green : heroColor }]}>{money(heroValue)}</Text>
                            {showBar ? (
                                <View style={[local.bar, { backgroundColor: T.chip }]}>
                                    <View style={[local.barFill, { width: `${share * 100}%`, backgroundColor: green }]} />
                                </View>
                            ) : null}
                            {showBar ? (
                                <Text style={[typography.footnote, { color: T.muted }]}>
                                    {l.paidCents > 0 || l.status !== "active" ? `${moneyShort(l.paid)} paid back of ${moneyShort(l.amount)}` : "Nothing paid back yet"}
                                    {l.dueDate && isActive ? ` · pay back by ${shortDate(l.dueDate)}` : ""}
                                </Text>
                            ) : l.dueDate ? (
                                <Text style={[typography.footnote, { color: T.muted }]}>Pay back by {shortDate(l.dueDate)}</Text>
                            ) : null}
                            <Text style={[typography.footnote, { color: T.muted }]}>{lentLine}</Text>
                        </View>

                        {/* Not confirmed yet */}
                        {l.status === "waiting" || l.status === "declined" ? (
                            <View style={[styles.card, local.box, { backgroundColor: l.status === "declined" ? T.warnBg : T.card }]}>
                                <Text style={[typography.body, { color: T.text }]}>
                                    {lending
                                        ? l.status === "declined"
                                            ? `${who} said this isn't right. Change it and send it again, or cancel it.`
                                            : `Waiting for ${who} to confirm. It counts once they do.`
                                        : `Is this right? It counts once you say yes.`}
                                </Text>
                                <View style={local.buttons}>
                                    {busy ? (
                                        <ActivityIndicator />
                                    ) : lending ? (
                                        <>
                                            <Pill label="Cancel loan" onPress={cancelLoan} T={T} />
                                            <Pill label="Change" onPress={() => setEditOpen(true)} primary T={T} />
                                        </>
                                    ) : (
                                        <>
                                            <Pill label="Not right" onPress={() => answer(false)} T={T} />
                                            <Pill label="Yes, that's right" onPress={() => answer(true)} primary T={T} />
                                        </>
                                    )}
                                </View>
                            </View>
                        ) : null}

                        {/* A payback waiting for the lender */}
                        {wp && isActive ? (
                            <View style={[styles.card, local.box, { backgroundColor: lending ? T.warnBg : T.card }]}>
                                {lending ? (
                                    <>
                                        <Text style={[typography.body, { color: T.text }]}>
                                            {who} says they paid you back <Text style={{ fontWeight: "600" }}>{money(wp.amount)}</Text>
                                        </Text>
                                        {wp.note ? <Text style={[typography.footnote, { color: T.muted }]}>“{wp.note}”</Text> : null}
                                        <View style={local.buttons}>
                                            {busy === "accept" || busy === "reject" ? (
                                                <ActivityIndicator />
                                            ) : (
                                                <>
                                                    <Pill label="Reject" onPress={() => rejectPayback(wp)} T={T} />
                                                    <Pill label="Accept" onPress={() => acceptPayback(wp)} primary T={T} />
                                                </>
                                            )}
                                        </View>
                                    </>
                                ) : (
                                    <View style={local.waitRow}>
                                        <Ionicons name="time-outline" size={20} color={T.accent} />
                                        <View style={{ flex: 1 }}>
                                            <Text style={[typography.body, { color: T.text }]}>{money(wp.amount)} sent</Text>
                                            <Text style={[typography.footnote, { color: T.muted }]}>Waiting for {who} to accept</Text>
                                        </View>
                                        {busy === `cancel-${wp._id}` ? (
                                            <ActivityIndicator />
                                        ) : (
                                            <Pressable onPress={() => cancelPayback(wp)} hitSlop={10} accessibilityRole="button">
                                                <Text style={[typography.subheadline, { color: T.accent }]}>Cancel</Text>
                                            </Pressable>
                                        )}
                                    </View>
                                )}
                            </View>
                        ) : null}

                        {/* Paybacks so far */}
                        {list.length ? (
                            <>
                                <SectionHeader title="PAID BACK" T={T} />
                                <View style={[styles.card, { backgroundColor: T.card }]}>
                                    {list.map((p, i) => (
                                        <View key={p._id}>
                                            {i > 0 ? <Separator T={T} /> : null}
                                            <View style={styles.row}>
                                                <View style={{ flex: 1, minWidth: 0 }}>
                                                    <Text style={[typography.body, { color: p.status === "rejected" ? T.muted : T.text, textDecorationLine: p.status === "rejected" ? "line-through" : "none" }]}>
                                                        {money(p.amount)}
                                                    </Text>
                                                    <Text style={[typography.footnote, { color: p.status === "rejected" ? T.danger : T.muted }]} numberOfLines={2}>
                                                        {shortDate(p.date)} · {paybackLine(p, lending, who)}
                                                    </Text>
                                                </View>
                                                {busy === `remove-${p._id}` || busy === `cancel-${p._id}` ? (
                                                    <ActivityIndicator />
                                                ) : lending && p.status === "accepted" && l.status !== "forgiven" ? (
                                                    <Pressable onPress={() => removePayback(p)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${money(p.amount)} payback`}>
                                                        <Text style={[typography.subheadline, { color: T.muted }]}>Remove</Text>
                                                    </Pressable>
                                                ) : !lending && p.status === "rejected" ? (
                                                    <Pressable onPress={() => cancelPayback(p)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Clear ${money(p.amount)} payback`}>
                                                        <Text style={[typography.subheadline, { color: T.muted }]}>Clear</Text>
                                                    </Pressable>
                                                ) : null}
                                            </View>
                                        </View>
                                    ))}
                                </View>
                            </>
                        ) : null}

                        {/* Paying back */}
                        {isActive && paying ? (
                            <>
                                <SectionHeader title={lending ? `${who.toUpperCase()} PAID YOU` : `YOU PAID ${who.toUpperCase()}`} T={T} />
                                <View style={[styles.card, { backgroundColor: T.card }]}>
                                    <View style={styles.row}>
                                        <Text style={[styles.rowLabel, { color: T.text }]}>Amount</Text>
                                        <View style={[styles.amountWrap, { flex: 1, justifyContent: "flex-end" }]}>
                                            <Text style={[typography.body, { color: amount ? T.text : T.placeholder }]}>$</Text>
                                            <TextInput
                                                value={amount}
                                                onChangeText={(v) => {
                                                    setAmount(cleanAmount(v));
                                                    setPayError(null);
                                                }}
                                                placeholder="0.00"
                                                placeholderTextColor={T.placeholder}
                                                keyboardType="decimal-pad"
                                                inputAccessoryViewID={DONE_BAR}
                                                editable={busy !== "pay"}
                                                autoFocus
                                                selectTextOnFocus
                                                style={[styles.amountInput, { color: T.text }]}
                                                accessibilityLabel="Amount"
                                            />
                                        </View>
                                    </View>
                                    <Separator T={T} />
                                    <TextInput
                                        value={note}
                                        onChangeText={setNote}
                                        placeholder="Note (optional)"
                                        placeholderTextColor={T.placeholder}
                                        editable={busy !== "pay"}
                                        maxLength={200}
                                        style={[typography.body, local.note, { color: T.text }]}
                                        accessibilityLabel="Note"
                                    />
                                </View>
                                {payError ? <Text style={[typography.footnote, { color: T.danger, marginHorizontal: 16 }]}>{payError}</Text> : null}
                                <View style={local.payButtons}>
                                    <Pressable onPress={() => setPaying(false)} disabled={busy === "pay"} style={({ pressed }) => [local.big, { flex: 1, backgroundColor: T.chip, opacity: pressed ? 0.7 : 1 }]}>
                                        <Text style={[typography.bodyEmphasized, { color: T.text }]}>Back</Text>
                                    </Pressable>
                                    <Pressable onPress={sendPayback} disabled={busy === "pay"} style={({ pressed }) => [local.big, { flex: 2, backgroundColor: T.accent, opacity: pressed ? 0.85 : 1 }]}>
                                        {busy === "pay" ? (
                                            <ActivityIndicator color="#fff" />
                                        ) : (
                                            <Text style={[typography.bodyEmphasized, { color: "#fff" }]}>
                                                {lending ? "Save" : "Send"} {Number.isFinite(parsed) && parsed > 0 ? money(parsed) : ""}
                                            </Text>
                                        )}
                                    </Pressable>
                                </View>
                                <Text style={[typography.footnote, { color: T.muted, textAlign: "center", marginHorizontal: 16 }]}>
                                    {lending ? "It counts straight away." : `${who} gets a notification to accept it.`}
                                </Text>
                            </>
                        ) : null}

                        {isActive && !paying ? (
                            <View style={{ gap: 6, marginTop: 8 }}>
                                <Pressable
                                    onPress={startPaying}
                                    disabled={!lending && !!wp}
                                    style={({ pressed }) => [local.big, { backgroundColor: !lending && wp ? T.chip : T.accent, opacity: pressed ? 0.85 : 1 }]}
                                    accessibilityRole="button"
                                    accessibilityState={{ disabled: !lending && !!wp }}
                                >
                                    <Text style={[typography.bodyEmphasized, { color: !lending && wp ? T.muted : "#fff" }]}>{lending ? `${who} paid me back` : `I paid ${who} back`}</Text>
                                </Pressable>
                                {lending ? (
                                    <Pressable onPress={forgive} disabled={!!busy} style={({ pressed }) => [local.link, { opacity: pressed ? 0.6 : 1 }]} accessibilityRole="button">
                                        {busy === "forgive" ? <ActivityIndicator /> : <Text style={[typography.body, { color: T.danger }]}>Forget the rest</Text>}
                                    </Pressable>
                                ) : wp ? (
                                    <Text style={[typography.footnote, { color: T.muted, textAlign: "center", marginHorizontal: 16 }]}>
                                        One payback waits at a time. Once {who} answers, you can send the next.
                                    </Text>
                                ) : null}
                            </View>
                        ) : null}

                        <View style={[styles.card, local.privacy, { backgroundColor: T.card }]}>
                            <Ionicons name="lock-closed-outline" size={16} color={T.muted} />
                            <Text style={[typography.footnote, { color: T.muted, flex: 1 }]}>Only you and {who} see this loan. It doesn't change anyone's balance, spending or goals.</Text>
                        </View>
                    </ScrollView>
                </View>
            </KeyboardAvoidingView>
            <KeyboardDoneBar id={DONE_BAR} />
            {lending ? <LendMoneyModal open={editOpen} onClose={() => setEditOpen(false)} housemates={housemates} loan={l} /> : null}
            {/* Banners show over this sheet while it's open (the app's own banner sits under it) */}
            <Toast config={createToastConfig(resolvedTheme)} topOffset={12} />
        </Modal>
    );
}

function paybackLine(p: Payback, lending: boolean, who: string) {
    if (p.status === "rejected") return lending ? "you said you didn't get it" : `${who} said they didn't get it`;
    if (lending) return p.byMe ? "you got it" : `${who} sent it, you accepted`;
    return p.byMe ? `you sent it, ${who} accepted` : `${who} marked it as got`;
}

function Pill({ label, onPress, primary, T }: { label: string; onPress: () => void; primary?: boolean; T: Tokens }) {
    return (
        <Pressable onPress={onPress} style={({ pressed }) => [local.pill, { backgroundColor: primary ? T.accent : T.chip, opacity: pressed ? 0.75 : 1 }]} accessibilityRole="button">
            <Text style={[typography.subheadlineEmphasized, { color: primary ? "#fff" : T.text }]}>{label}</Text>
        </Pressable>
    );
}

const local = StyleSheet.create({
    hero: { padding: 16, gap: 4 },
    heroValue: { fontSize: 34, lineHeight: 41, fontWeight: "700", fontVariant: ["tabular-nums"] },
    bar: { height: 6, borderRadius: 3, overflow: "hidden", marginVertical: 6 },
    barFill: { height: 6, borderRadius: 3 },
    box: { padding: 14, gap: 4 },
    buttons: { flexDirection: "row", gap: 10, marginTop: 10, minHeight: 44, alignItems: "center" },
    pill: { flex: 1, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
    waitRow: { flexDirection: "row", alignItems: "center", gap: 12 },
    note: { paddingHorizontal: 16, paddingVertical: 14, minHeight: 48 },
    payButtons: { flexDirection: "row", gap: 10 },
    big: { height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center" },
    link: { height: 44, alignItems: "center", justifyContent: "center" },
    privacy: { flexDirection: "row", alignItems: "flex-start", gap: 10, padding: 14, marginTop: 8 },
});
