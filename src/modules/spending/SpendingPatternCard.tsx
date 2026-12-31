// src/modules/spending/SpendingPatternCard.tsx
// "Your spending pattern" on the Dashboard, right after Goals: this week (Monday to Sunday) against your usual.
//   This week's real dates ("Mon 14 – Sun 20 Dec") · pace badge (On track / Spending faster than usual / Quieter than usual)
//   $142 of a usual $180–$240 week, and a bar
//   up to 2 categories already past the top of their usual week ("Eating out $64 · usual ~$35")
//   a big buy this week: "+ $1,400 TV · one-off, not counted" (tap to count it)
//   last week looked light: "Was it a normal week?" Quiet week / Missed some / Add what I missed
//   otherwise, a cost paid every month: "Spotify looks like a monthly bill" · Add it as a bill
//   footer: "Based on 8 normal weeks" · Your pattern ›
// Under 2 normal weeks it's still learning: this week's total and a line saying so.
// Always this week, whatever period the Dashboard shows. Tapping opens the pattern page.
import React, { useState } from "react";
import { KeyboardDoneBar } from "@/src/components/KeyboardDoneBar";
import { ActivityIndicator, Alert, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@/src/components/Icon";
import { router } from "expo-router";
import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { accentAlpha, accentColor } from "../../theme/accent";
import { useStateColors, shortDate } from "../goals/format";
import { CAT, FALLBACK, catLabel } from "../dashboard/components/period/CategorySectionCard";
import { BillNudge } from "./BillNudge";
import { checkReason, dollars, PACE_LABEL, rangeText, useAnswerWeek, useChooseOneOff, useSpendingPattern, weekDates, type SpendingPattern, type WeekAnswer } from "./api";
import { cleanAmount } from "../income/AddIncomeModal"; // at most 2 decimals

/** Its own name, so another sheet closing never takes this one's Done button away */
const DONE_BAR = "done-bar-SpendingPatternCard";

type Props = {
    /** The section title above the card; hidden along with the card */
    header?: React.ReactNode;
    /** Wraps the card (the Dashboard's appear animation) */
    wrap?: (card: React.ReactElement) => React.ReactElement;
};

export function useCardTokens(isDark: boolean) {
    return {
        card: isDark ? "#1C1C1E" : "#FFFFFF",
        text: isDark ? "#FFFFFF" : "#000000",
        muted: isDark ? "rgba(235,235,245,0.6)" : "rgba(60,60,67,0.6)",
        faint: isDark ? "rgba(235,235,245,0.3)" : "rgba(60,60,67,0.3)",
        sep: isDark ? "rgba(84,84,88,0.6)" : "rgba(60,60,67,0.18)",
        track: isDark ? "rgba(118,118,128,0.3)" : "rgba(118,118,128,0.16)",
        inset: isDark ? "rgba(118,118,128,0.18)" : "rgba(118,118,128,0.1)",
        accent: accentColor(isDark),
        accentSoft: accentAlpha(isDark, isDark ? 0.2 : 0.14),
        pressed: isDark ? "#2C2C2E" : "#E5E5EA",
    };
}
type CardTokens = ReturnType<typeof useCardTokens>;

const openPage = () => router.push("/dashboard/spending" as any);

export function SpendingPatternCard({ header = null, wrap = (c) => c }: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useCardTokens(isDark);
    const q = useSpendingPattern();
    const p = q.data;

    // A server without the pattern yet (or offline with nothing loaded): show nothing
    if (q.isError && !p) return null;

    if (q.isLoading && !p) {
        return (
            <>
                {header}
                {wrap(
                    <View style={[s.card, s.center, { backgroundColor: T.card }]}>
                        <ActivityIndicator color={T.muted} />
                    </View>
                )}
            </>
        );
    }
    if (!p) return null;

    return (
        <>
            {header}
            {wrap(
                <View style={[s.card, { backgroundColor: T.card }]}>
                    {p.status === "learning" ? (
                        <Learning p={p} T={T} />
                    ) : p.status === "stale" ? (
                        <Stale p={p} T={T} />
                    ) : (
                        <ThisWeek p={p} T={T} isDark={isDark} />
                    )}
                    {p.check ? <WeekCheck check={p.check} T={T} /> : p.looksMonthly[0] ? <BillNudge item={p.looksMonthly[0]} variant="card" T={T} /> : null}
                    <View style={[s.sep, { backgroundColor: T.sep }]} />
                    <Pressable onPress={openPage} style={({ pressed }) => [s.footer, { opacity: pressed ? 0.6 : 1 }]} accessibilityRole="button" accessibilityLabel="Open your spending pattern">
                        <Text style={[typography.footnote, { color: T.muted, flex: 1 }]} numberOfLines={1}>
                            {p.status === "learning" ? "How this works" : `Based on ${p.normalWeeks} normal ${p.normalWeeks === 1 ? "week" : "weeks"}`}
                        </Text>
                        <Text style={[typography.footnote, { color: T.accent }]}>Your pattern</Text>
                        <Ionicons name="chevron-forward" size={14} color={T.accent} />
                    </Pressable>
                </View>
            )}
        </>
    );
}

/** The top of the card opens the pattern page */
function Top({ children, label }: { children: React.ReactNode; label: string }) {
    return (
        <Pressable onPress={openPage} accessibilityRole="button" accessibilityLabel={label}>
            {({ pressed }) => <View style={{ opacity: pressed ? 0.7 : 1 }}>{children}</View>}
        </Pressable>
    );
}

function Learning({ p, T }: { p: SpendingPattern; T: CardTokens }) {
    return (
        <Top label={`Your spending this week, ${weekDates(p.thisWeek.from, p.thisWeek.to)}`}>
            <View style={s.top}>
                <Text style={[typography.footnote, { color: T.muted }]}>{weekDates(p.thisWeek.from, p.thisWeek.to)}</Text>
                <Text style={[typography.title2, { color: T.text, marginTop: 2 }]}>{dollars(p.thisWeek.spent)}</Text>
                <Text style={[typography.footnote, { color: T.muted, marginTop: 6 }]}>
                    We're learning your usual spending. Keep adding your costs and it'll show here after 2 normal weeks.
                </Text>
            </View>
        </Top>
    );
}

function Stale({ p, T }: { p: SpendingPattern; T: CardTokens }) {
    return (
        <Top label="Your usual spending">
            <View style={s.top}>
                <Text style={[typography.footnote, { color: T.muted }]}>Your usual week</Text>
                <Text style={[typography.title2, { color: T.text, marginTop: 2 }]}>{p.usualWeek ? rangeText(p.usualWeek) : "—"}</Text>
                <Text style={[typography.footnote, { color: T.muted, marginTop: 6 }]}>
                    {p.lastLoggedDay ? `Nothing logged since ${shortDate(p.lastLoggedDay)}, so this week isn't compared yet.` : "Nothing logged lately."}
                </Text>
            </View>
        </Top>
    );
}

function ThisWeek({ p, T, isDark }: { p: SpendingPattern; T: CardTokens; isDark: boolean }) {
    const states = useStateColors(isDark);
    const chooseOneOff = useChooseOneOff();
    const w = p.thisWeek;
    const u = p.usualWeek!;
    const badge =
        w.pace === "on_track"
            ? { fg: states.on_track.fg, bg: states.on_track.bg, bar: states.on_track.bar }
            : w.pace === "faster"
              ? { fg: states.tight.fg, bg: states.tight.bg, bar: states.tight.bar }
              : w.pace === "quieter"
                ? { fg: T.muted, bg: T.inset, bar: T.accent }
                : null;
    const scale = Math.max(u.high, 1) * 1.08; // the usual top sits just short of the end, so going past it fills the bar
    const fill = Math.min(1, w.spent / scale);

    function askCount(o: SpendingPattern["thisWeek"]["oneOffs"][number]) {
        Alert.alert(
            `Count ${o.name} as usual spending?`,
            `It's ${dollars(o.amount)}, much more than you usually spend on one thing, so it's kept out of your usual week.`,
            [
                { text: "Keep as one-off", style: "cancel" },
                {
                    text: "Count it",
                    onPress: () =>
                        chooseOneOff.mutate({ costId: o._id, counted: true }, { onError: (e: any) => Alert.alert("Couldn't save that", e?.response?.data?.message || e?.message || "Try again.") }),
                },
            ],
        );
    }

    return (
        <>
            <Top label={`Your spending this week, ${weekDates(w.from, w.to)}`}>
                <View style={s.top}>
                    <View style={s.row}>
                        {/* Real dates: the card is always this week, whatever period the dashboard shows */}
                        <Text style={[typography.footnote, { color: T.muted, flex: 1 }]} numberOfLines={1}>{weekDates(w.from, w.to)}</Text>
                        {badge && w.pace ? (
                            <View style={[s.badge, { backgroundColor: badge.bg }]}>
                                <Text style={[typography.caption1, { color: badge.fg, fontWeight: "600" }]}>{PACE_LABEL[w.pace]}</Text>
                            </View>
                        ) : null}
                    </View>
                    <Text style={{ marginTop: 2 }}>
                        <Text style={[typography.title2, { color: T.text }]}>{dollars(w.spent)}</Text>
                        <Text style={[typography.subheadline, { color: T.muted }]}>{`  of a usual ${rangeText(u)} week`}</Text>
                    </Text>
                    <View style={[s.track, { backgroundColor: T.track }]}>
                        <View style={[s.fill, { width: `${fill * 100}%`, backgroundColor: badge?.bar ?? T.accent }]} />
                    </View>
                </View>
            </Top>

            {w.above.map((a) => {
                const cat = CAT[a.category] ?? FALLBACK;
                return (
                    <View key={a.category} style={s.lineRow}>
                        <View style={[s.catIcon, { backgroundColor: isDark ? cat.dark : cat.light }]}>
                            <Ionicons name={cat.icon} size={13} color="#FFFFFF" />
                        </View>
                        <Text style={[typography.subheadline, { color: T.text, flex: 1 }]} numberOfLines={1}>
                            {catLabel(a.category)}
                        </Text>
                        <Text style={[typography.subheadline, { color: T.text, fontWeight: "600" }]}>{dollars(a.spent)}</Text>
                        <Text style={[typography.footnote, { color: T.muted }]}>{` · usual ~${dollars(a.usual)}`}</Text>
                    </View>
                );
            })}

            {w.oneOffs.map((o) => (
                <Pressable key={o._id} onPress={() => askCount(o)} style={({ pressed }) => [s.lineRow, { opacity: pressed ? 0.6 : 1 }]} accessibilityRole="button">
                    <Text style={[typography.footnote, { color: T.muted, flex: 1 }]} numberOfLines={1}>
                        + {dollars(o.amount)} {o.name} · one-off, not counted
                    </Text>
                    <Ionicons name="information-circle-outline" size={16} color={T.faint} />
                </Pressable>
            ))}

            {w.nowAndThen >= 1 ? (
                <View style={s.lineRow}>
                    <Text style={[typography.footnote, { color: T.muted }]}>+ {dollars(w.nowAndThen)} on things you buy now and then</Text>
                </View>
            ) : null}
        </>
    );
}

/** "Was it a normal week?" once, when last week looked light. Unanswered weeks are left out anyway. */
function WeekCheck({ check, T }: { check: NonNullable<SpendingPattern["check"]>; T: CardTokens }) {
    const answer = useAnswerWeek();
    const [adding, setAdding] = useState(false);
    const [amount, setAmount] = useState("");
    const fail = (e: any) => Alert.alert("Couldn't save that", e?.response?.data?.message || e?.message || "Try again.");
    const send = (a: WeekAnswer, value?: number) => answer.mutate({ weekStart: check.weekStart, answer: a, amount: value }, { onError: fail });
    const busy = answer.isPending;

    function saveAmount() {
        const value = Number(amount.replace(/[^0-9.]/g, ""));
        if (!value || value < 1) {
            Alert.alert("How much was missed?", "Put a rough amount, like 60.");
            return;
        }
        Keyboard.dismiss();
        send("added", Math.round(value));
    }

    return (
        <View style={[s.check, { backgroundColor: T.inset }]}>
            <Text style={[typography.subheadlineEmphasized, { color: T.text }]}>Was last week a normal week?</Text>
            <Text style={[typography.footnote, { color: T.muted, marginTop: 2 }]}>
                {checkReason(check, catLabel)} Your answer keeps your usual spending right.
            </Text>
            {adding ? (
                <View style={s.addRow}>
                    <View style={[s.amountBox, { backgroundColor: T.card }]}>
                        <Text style={[typography.body, { color: T.muted }]}>$</Text>
                        <KeyboardDoneBar id={DONE_BAR} />
                        <TextInput
                            value={amount}
                            onChangeText={(v) => setAmount(cleanAmount(v))}
                            placeholder="About how much?"
                            placeholderTextColor={T.faint}
                            keyboardType="decimal-pad"
                            inputAccessoryViewID={DONE_BAR}
                            autoFocus
                            style={[typography.body, { color: T.text, flex: 1, paddingVertical: 0 }]}
                            accessibilityLabel="About how much was missed"
                        />
                    </View>
                    <Pressable onPress={saveAmount} disabled={busy} style={({ pressed }) => [s.choice, { backgroundColor: T.accentSoft, opacity: pressed || busy ? 0.6 : 1 }]}>
                        <Text style={[typography.footnoteEmphasized, { color: T.accent }]}>Save</Text>
                    </Pressable>
                    <Pressable onPress={() => setAdding(false)} hitSlop={8} accessibilityLabel="Cancel">
                        <Ionicons name="close" size={18} color={T.muted} />
                    </Pressable>
                </View>
            ) : (
                <View style={s.choices}>
                    <Choice label="Quiet week" onPress={() => send("quiet")} T={T} disabled={busy} />
                    <Choice label="Missed some" onPress={() => send("missed")} T={T} disabled={busy} />
                    <Choice label="Add what I missed" onPress={() => setAdding(true)} T={T} disabled={busy} />
                </View>
            )}
        </View>
    );
}

function Choice({ label, onPress, T, disabled }: { label: string; onPress: () => void; T: CardTokens; disabled?: boolean }) {
    return (
        <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => [s.choice, { backgroundColor: T.accentSoft, opacity: pressed || disabled ? 0.6 : 1 }]} accessibilityRole="button">
            <Text style={[typography.footnoteEmphasized, { color: T.accent }]}>{label}</Text>
        </Pressable>
    );
}

const s = StyleSheet.create({
    card: { borderRadius: 16, paddingHorizontal: 16, overflow: "hidden" },
    center: { paddingVertical: 28, alignItems: "center" },
    top: { paddingTop: 14, paddingBottom: 12 },
    row: { flexDirection: "row", alignItems: "center", gap: 8 },
    badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
    track: { height: 8, borderRadius: 4, marginTop: 10, overflow: "hidden" },
    fill: { height: "100%", borderRadius: 4 },
    lineRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingBottom: 10 },
    catIcon: { width: 22, height: 22, borderRadius: 6, alignItems: "center", justifyContent: "center" },
    check: { borderRadius: 12, padding: 12, marginBottom: 12 },
    choices: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
    choice: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14 },
    addRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 },
    amountBox: { flex: 1, flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 },
    sep: { height: StyleSheet.hairlineWidth },
    footer: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 12 },
});
