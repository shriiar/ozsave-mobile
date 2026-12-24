// src/modules/spending/SpendingPatternPage.tsx
// Your spending pattern: a page in the Home tab, opened from the Dashboard's "Your spending pattern" card.
//   Usual week: $180–$240, based on 8 normal weeks (plus ~$20 a week on things you buy now and then)
//   Every week:    Groceries ~$70 a week · Woolies, about once a week
//   Now and then:  Travel ~$120 each time · about every 6 weeks
//   One-offs:      big buys kept out of your usual (tap to count one)
//   Looks like a bill: paid every month at about the same price ("Add as bill")
//   How this is worked out (tap to open)
// Bills aren't here: they're counted on their own days.
import React, { useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@/src/components/Icon";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { LargeTitleHeader, backHeaderHeightEstimate, useSafeTop } from "../../components/LargeTitleHeader";
import { usePullRefresh } from "../../hooks/usePullRefresh";
import { useRemountOnThemeRefocus } from "../../hooks/useRemountOnThemeRefocus";
import { useTokens, type Tokens } from "../cost/AddCostModal";
import { shortDate, useStateColors } from "../goals/format";
import { CAT, FALLBACK, catLabel } from "../dashboard/components/period/CategorySectionCard";
import { BillNudge } from "./BillNudge";
import { dollars, rangeText, useChooseOneOff, useSpendingPattern, type PatternCategory, type SpendingPattern } from "./api";

export default function SpendingPatternPage() {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const insets = useSafeAreaInsets();
    const q = useSpendingPattern();
    const p = q.data;
    const [howOpen, setHowOpen] = useState(false);
    const chooseOneOff = useChooseOneOff();

    const page = isDark ? "#000000" : "#F2F2F7";
    const safeTop = useSafeTop();
    const [headerHeight, setHeaderHeight] = useState(() => backHeaderHeightEstimate(safeTop));
    const topInset = headerHeight + 8;
    const remountKey = useRemountOnThemeRefocus();
    const scrollRef = useRef<ScrollView>(null);
    const listRef = useRef({
        scrollToOffset: ({ offset, animated }: { offset: number; animated?: boolean }) => scrollRef.current?.scrollTo({ y: offset, animated }),
    });
    const { pulling, onRefresh, onScroll, onDragStart, onDragEnd, onRest } = usePullRefresh(listRef, () => q.refetch());

    const weekly = (p?.categories ?? []).filter((c) => c.kind === "weekly");
    const occasional = (p?.categories ?? []).filter((c) => c.kind === "now_and_then");
    const oneOffs = p?.oneOffs ?? [];

    function askOneOff(o: SpendingPattern["oneOffs"][number]) {
        const save = (counted: boolean) =>
            chooseOneOff.mutate({ costId: o._id, counted }, { onError: (e: any) => Alert.alert("Couldn't save that", e?.response?.data?.message || e?.message || "Try again.") });
        if (o.counted) {
            Alert.alert(`Keep ${o.name} as a one-off?`, "It comes out of your usual week again.", [
                { text: "Cancel", style: "cancel" },
                { text: "Keep as one-off", onPress: () => save(false) },
            ]);
        } else {
            Alert.alert(`Count ${o.name} as usual spending?`, `It's ${dollars(o.amount)}, much more than you usually spend on one thing, so it's kept out of your usual week.`, [
                { text: "Keep as one-off", style: "cancel" },
                { text: "Count it", onPress: () => save(true) },
            ]);
        }
    }

    return (
        <View key={remountKey} style={{ flex: 1, backgroundColor: page }}>
            <LargeTitleHeader title="Spending pattern" backLabel="Dashboard" onBack={() => router.back()} isDark={isDark} onHeight={setHeaderHeight} />
            <ScrollView
                ref={scrollRef}
                contentInsetAdjustmentBehavior="never"
                automaticallyAdjustContentInsets={false}
                showsVerticalScrollIndicator={false}
                alwaysBounceVertical
                scrollEventThrottle={16}
                onScroll={onScroll}
                onScrollBeginDrag={onDragStart}
                onScrollEndDrag={onDragEnd}
                onMomentumScrollEnd={onRest}
                contentContainerStyle={[s.body, { paddingTop: topInset, paddingBottom: insets.bottom + 110 }]}
                refreshControl={<RefreshControl refreshing={pulling} onRefresh={onRefresh} tintColor={T.muted} progressViewOffset={topInset} />}
            >
                {q.isLoading && !p ? <ActivityIndicator style={{ marginTop: 40 }} color={T.muted} /> : null}
                {q.isError && !p ? (
                    <Text style={[typography.subheadline, { color: T.muted, textAlign: "center", marginTop: 40 }]}>Couldn't load your spending. Pull down to try again.</Text>
                ) : null}

                {p ? <Summary p={p} T={T} /> : null}

                {weekly.length ? (
                    <Section title="Every week" T={T}>
                        {weekly.map((c, i) => (
                            <CategoryRow key={c.category} c={c} first={i === 0} T={T} isDark={isDark} />
                        ))}
                    </Section>
                ) : null}

                {occasional.length ? (
                    <Section title="Now and then" T={T}>
                        {occasional.map((c, i) => (
                            <CategoryRow key={c.category} c={c} first={i === 0} T={T} isDark={isDark} />
                        ))}
                    </Section>
                ) : null}

                {oneOffs.length ? (
                    <Section title="One-offs" note="Big buys are kept out of your usual week. Tap one to change that." T={T}>
                        {oneOffs.map((o, i) => (
                            <Pressable key={o._id} onPress={() => askOneOff(o)} style={({ pressed }) => [s.row, { backgroundColor: pressed ? T.chip : "transparent" }]} accessibilityRole="button">
                                {i > 0 ? <View style={[s.rowSep, { backgroundColor: T.separator }]} /> : null}
                                <CatIcon category={o.category} isDark={isDark} />
                                <View style={{ flex: 1, minWidth: 0 }}>
                                    <Text style={[typography.body, { color: T.text }]} numberOfLines={1}>
                                        {o.name}
                                    </Text>
                                    <Text style={[typography.footnote, { color: T.muted }]} numberOfLines={1}>
                                        {shortDate(o.date)} · {o.counted ? "counted as usual" : "not in your usual"}
                                    </Text>
                                </View>
                                <Text style={[typography.body, { color: T.text }]}>{dollars(o.amount)}</Text>
                            </Pressable>
                        ))}
                    </Section>
                ) : null}

                {p?.looksMonthly.length ? (
                    <Section title="Looks like a bill" note="Paid about the same every month. Add it as a bill and it's planned for on its own day." T={T}>
                        {p.looksMonthly.map((m, i) => (
                            <View key={m.name}>
                                {i > 0 ? <View style={[s.rowSep, { backgroundColor: T.separator }]} /> : null}
                                <BillNudge item={m} variant="row" T={T} />
                            </View>
                        ))}
                    </Section>
                ) : null}

                {p ? (
                    <Pressable onPress={() => setHowOpen((v) => !v)} style={({ pressed }) => [s.howLink, { opacity: pressed ? 0.6 : 1 }]} accessibilityRole="button">
                        <Ionicons name="help-circle-outline" size={16} color={T.muted} />
                        <Text style={[typography.footnote, { color: T.muted }]}>How this is worked out</Text>
                        <Ionicons name={howOpen ? "chevron-up" : "chevron-down"} size={14} color={T.muted} />
                    </Pressable>
                ) : null}
                {p && howOpen ? <HowItWorks T={T} isDark={isDark} weeks={p.normalWeeks} /> : null}
            </ScrollView>
        </View>
    );
}

function Summary({ p, T }: { p: SpendingPattern; T: Tokens }) {
    let note: string | null = null;
    if (p.status === "learning") note = "We're learning your usual spending. Keep adding your costs and it'll show here after 2 normal weeks.";
    else if (p.status === "building") note = "Still settling: it gets steadier after 5 normal weeks.";
    else if (p.status === "stale" && p.lastLoggedDay) note = `Based on your spending up to ${shortDate(p.lastLoggedDay)}. Nothing's been logged since.`;
    return (
        <View style={[s.card, s.summary, { backgroundColor: T.card }]}>
            <Text style={[typography.footnote, { color: T.muted }]}>Your usual week</Text>
            <Text style={[typography.title1, { color: T.text, marginTop: 2 }]}>{p.usualWeek ? rangeText(p.usualWeek) : "Still learning"}</Text>
            {p.usualWeek ? (
                <Text style={[typography.footnote, { color: T.muted, marginTop: 4 }]}>
                    Based on {p.normalWeeks} normal {p.normalWeeks === 1 ? "week" : "weeks"}, recent ones counting most. Bills aren't included.
                </Text>
            ) : null}
            {p.usualWeek && p.nowAndThenWeekly >= 1 ? (
                <Text style={[typography.footnote, { color: T.muted, marginTop: 4 }]}>Plus about {dollars(p.nowAndThenWeekly)} a week on things you buy now and then.</Text>
            ) : null}
            {note ? <Text style={[typography.footnote, { color: T.warnText, marginTop: 8 }]}>{note}</Text> : null}
        </View>
    );
}

function Section({ title, note, T, children }: { title: string; note?: string; T: Tokens; children: React.ReactNode }) {
    return (
        <View style={{ marginTop: 22 }}>
            <Text style={[typography.footnote, s.sectionTitle, { color: T.muted }]}>{title.toUpperCase()}</Text>
            <View style={[s.card, { backgroundColor: T.card }]}>{children}</View>
            {note ? <Text style={[typography.footnote, s.sectionNote, { color: T.muted }]}>{note}</Text> : null}
        </View>
    );
}

function CatIcon({ category, isDark }: { category: string; isDark: boolean }) {
    const cat = CAT[category] ?? FALLBACK;
    return (
        <View style={[s.catIcon, { backgroundColor: isDark ? cat.dark : cat.light }]}>
            <Ionicons name={cat.icon} size={16} color="#FFFFFF" />
        </View>
    );
}

/** "about 3 a week, ~$12 each" or "Woolies, about once a week" */
function weeklyDetail(c: PatternCategory) {
    const times = c.timesPerWeek >= 2 ? `about ${Math.round(c.timesPerWeek)} a week, ~${dollars(c.typicalCost)} each` : "about once a week";
    return c.topName ? `Mostly ${c.topName}, ${times}` : times.charAt(0).toUpperCase() + times.slice(1);
}

function CategoryRow({ c, first, T, isDark }: { c: PatternCategory; first: boolean; T: Tokens; isDark: boolean }) {
    const weekly = c.kind === "weekly";
    const every = c.everyWeeks ? Math.max(1, Math.round(c.everyWeeks)) : null;
    return (
        <View style={s.row}>
            {!first ? <View style={[s.rowSep, { backgroundColor: T.separator }]} /> : null}
            <CatIcon category={c.category} isDark={isDark} />
            <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[typography.body, { color: T.text }]} numberOfLines={1}>
                    {catLabel(c.category)}
                </Text>
                <Text style={[typography.footnote, { color: T.muted }]} numberOfLines={2}>
                    {weekly ? weeklyDetail(c) : every && every > 1 ? `About every ${every} weeks` : "Most weeks, but not all"}
                </Text>
            </View>
            <Text style={[typography.body, { color: T.text }]}>{weekly ? `~${dollars(c.weekly)}` : `~${dollars(c.typicalCost)}`}</Text>
            <Text style={[typography.footnote, { color: T.muted }]}>{weekly ? " a week" : " a time"}</Text>
        </View>
    );
}

/** How the usual week is worked out, as steps on a line (the same look as Goals' "How your goals fill up") */
function HowItWorks({ T, isDark, weeks }: { T: Tokens; isDark: boolean; weeks: number }) {
    const colors = useStateColors(isDark);
    const steps: { icon: keyof typeof Ionicons.glyphMap; title: string; detail: string; c: { fg: string; bg: string } }[] = [
        {
            icon: "calendar-outline",
            title: "Your last 12 weeks",
            detail: "Monday to Sunday, using your share of the costs you add. Only your own costs.",
            c: { fg: T.accent, bg: T.accentSoft },
        },
        {
            icon: "checkmark",
            title: "Only normal weeks count",
            detail: "A week where only a coffee got logged is left out, unless you say it was a quiet week.",
            c: colors.on_track,
        },
        {
            icon: "remove",
            title: "Bills and big one-offs stay out",
            detail: "Bills are counted on their own days. You can count a one-off if it really is usual.",
            c: colors.past,
        },
        {
            icon: "stats-chart",
            title: "Your usual week is a range",
            detail: `The middle of your ${weeks > 1 ? `${weeks} ` : ""}normal weeks, recent ones counting most. Goals plan with the top of it, to be safe.`,
            c: { fg: T.accent, bg: T.accentSoft },
        },
    ];
    return (
        <View style={[s.card, s.flow, { backgroundColor: T.card }]}>
            <Text style={[typography.subheadlineEmphasized, { color: T.text, marginBottom: 12 }]}>How your usual week is worked out</Text>
            {steps.map((st, i) => (
                <View key={st.title} style={s.flowRow}>
                    <View style={s.flowRail}>
                        <View style={[s.flowDot, { backgroundColor: st.c.bg }]}>
                            <Ionicons name={st.icon} size={15} color={st.c.fg} />
                        </View>
                        {i < steps.length - 1 ? <View style={[s.flowLine, { backgroundColor: T.separator }]} /> : null}
                    </View>
                    <View style={[s.flowText, i < steps.length - 1 && { paddingBottom: 14 }]}>
                        <Text style={[typography.body, { color: T.text }]}>{st.title}</Text>
                        <Text style={[typography.footnote, { color: T.muted, marginTop: 1 }]}>{st.detail}</Text>
                    </View>
                </View>
            ))}
        </View>
    );
}

const s = StyleSheet.create({
    body: { paddingHorizontal: 16 },
    card: { borderRadius: 16, overflow: "hidden" },
    summary: { paddingHorizontal: 16, paddingVertical: 16 },
    sectionTitle: { marginLeft: 16, marginBottom: 6 },
    sectionNote: { marginHorizontal: 16, marginTop: 6 },
    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 11 },
    rowSep: { position: "absolute", top: 0, right: 0, left: 16 + 30 + 12, height: StyleSheet.hairlineWidth },
    catIcon: { width: 30, height: 30, borderRadius: 8, alignItems: "center", justifyContent: "center" },
    howLink: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 18 },
    flow: { padding: 16 },
    flowRow: { flexDirection: "row", gap: 12 },
    flowRail: { alignItems: "center", width: 30 },
    flowDot: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
    flowLine: { width: 2, flex: 1, marginVertical: 3, borderRadius: 1 },
    flowText: { flex: 1, minWidth: 0, paddingTop: 4 },
});
