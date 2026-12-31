// src/modules/loan/LoansCard.tsx
// Loans on the Dashboard, a card of their own under Who owes whom (and shown with no house too):
//   LOANS
//   [ Coming back to you  $750.00  ·  You'll pay back $150.00 ]      (one big number, the other under it)
//   [ CT  You lent Cara $1,000 · $300 paid back · by 1 Mar     $700 to come › ]
//   [ DM  Dana lent you $150 · Pay back by 15 Jan              $150 to pay  › ]
//   [ + Add a loan ]
// What's coming back and what you'll pay back are never added together: each is paid back to its own person.
// Tapping a row opens the loan. Nothing here changes who owes whom, spending or goals.
// A server without loans yet: nothing shows (not even the heading).
import React, { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Pressable, StyleSheet, Text, View, type TextStyle } from "react-native";
import { Ionicons } from "@/src/components/Icon";
import { useScreenActive } from "@/src/hooks/useScreenActive";
import { RollingNumber } from "../../components/RollingText";
import { useTheme } from "../../context/ThemeContext";
import { typography } from "../../theme/typography";
import { loanKeys, useLoans } from "./hooks";
import type { Loan } from "./api";
import { initials, isOpen, money, moneyShort, rowText } from "./format";
import { AddLoanModal } from "./AddLoanModal";
import { LoanSheet } from "./LoanSheet";

type Member = { _id: string; name: string };

type Props = {
    meId: string;
    /** the house's people (none with no house: then loans are with people by name) */
    members: Member[];
    /** the Dashboard's section heading style */
    headerStyle: TextStyle | TextStyle[];
    /** the Dashboard's card wrapper (its fade-in) */
    wrap: (card: React.ReactNode) => React.ReactNode;
    /** open this loan's sheet (a loan row in "Needs your attention" was tapped) */
    openRequest?: { id: string; at: number } | null;
    /** the request above was dealt with (so it isn't opened again) */
    onOpenHandled?: () => void;
    /** a sheet (Add a loan, or a loan) is open on this card: the Dashboard doesn't move the card meanwhile */
    onBusyChange?: (busy: boolean) => void;
};

export function LoansCard({ meId, members, headerStyle, wrap, openRequest, onOpenHandled, onBusyChange }: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useMemo(
        () => ({
            card: isDark ? "#1C1C1E" : "#FFFFFF",
            text: isDark ? "#FFFFFF" : "#000000",
            muted: isDark ? "rgba(235,235,245,0.6)" : "rgba(60,60,67,0.6)",
            sep: isDark ? "rgba(84,84,88,0.6)" : "rgba(60,60,67,0.18)",
            avatarBg: isDark ? "rgba(118,118,128,0.24)" : "rgba(118,118,128,0.12)",
            avatarFg: isDark ? "rgba(235,235,245,0.85)" : "rgba(60,60,67,0.85)",
            red: isDark ? "#FF453A" : "#D70015",
            green: isDark ? "#30D158" : "#248A3D",
            accent: isDark ? "#FF9F0A" : "#FF9500",
        }),
        [isDark]
    );

    // On screen (Dashboard showing, app open): keep the loans fresh, and re-read them on coming back
    const { isActiveScreen } = useScreenActive();
    const { data, refetch } = useLoans(!!meId, isActiveScreen);
    useEffect(() => {
        if (isActiveScreen && meId) refetch();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isActiveScreen]);
    const queryClient = useQueryClient();
    const [openId, setOpenId] = useState<string | null>(null);
    const [addOpen, setAddOpen] = useState(false);

    const housemates = useMemo(() => members.filter((m) => String(m._id) !== String(meId)), [members, meId]);

    const all = useMemo(() => [...(data?.lent ?? []), ...(data?.borrowed ?? [])], [data]);
    // Open ones first (newest first), then the paid back ones
    const rows = useMemo(
        () => [...all].sort((a, b) => Number(!isOpen(a)) - Number(!isOpen(b)) || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
        [all]
    );
    const comingBack = useMemo(() => sumLeft(data?.lent ?? []), [data?.lent]);
    const payBack = useMemo(() => sumLeft(data?.borrowed ?? []), [data?.borrowed]);
    const open = useMemo(() => all.find((l) => l._id === openId) ?? null, [all, openId]);

    useEffect(() => {
        if (!openRequest) return;
        if (all.some((l) => l._id === openRequest.id)) setOpenId(openRequest.id);
        onOpenHandled?.();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [openRequest?.at]);

    const busy = addOpen || !!open;
    useEffect(() => {
        onBusyChange?.(busy);
    }, [busy, onBusyChange]);
    useEffect(() => () => onBusyChange?.(false), [onBusyChange]);

    // No loans on this server yet (or not loaded): nothing at all
    if (!data) return null;

    const hero =
        comingBack > 0.004
            ? { label: "Coming back to you", value: comingBack, color: T.green, under: payBack > 0.004 ? `You'll pay back ${money(payBack)}` : null }
            : payBack > 0.004
              ? { label: "You'll pay back", value: payBack, color: T.red, under: null }
              : null;

    return (
        <>
            <Text style={headerStyle}>Loans</Text>
            {wrap(
                <View style={[styles.card, { backgroundColor: T.card }]}>
                    {hero ? (
                        <View style={styles.hero}>
                            <Text style={[typography.footnote, { color: T.muted }]}>{hero.label}</Text>
                            <View style={{ marginTop: 1 }}>
                                <RollingNumber value={hero.value} text={money(hero.value)} height={34} style={[styles.heroValue, { color: hero.color }]} />
                            </View>
                            {hero.under ? <Text style={[typography.footnote, { color: T.muted }]}>{hero.under}</Text> : null}
                        </View>
                    ) : null}

                    {rows.map((l, i) => {
                        const t = rowText(l);
                        const closed = !isOpen(l);
                        const amountColor = t.amountTone === "green" ? T.green : t.amountTone === "red" ? T.red : T.muted;
                        return (
                            <View key={l._id}>
                                {i > 0 || hero ? <View style={[i === 0 ? styles.sep : styles.insetSep, { backgroundColor: T.sep }]} /> : null}
                                <Pressable
                                    onPress={() => {
                                        setOpenId(l._id);
                                        // The other person may have just done something: show it
                                        queryClient.invalidateQueries({ queryKey: loanKeys.list });
                                    }}
                                    style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : closed ? 0.7 : 1 }]}
                                    accessibilityRole="button"
                                    accessibilityLabel={`${t.title}. ${t.subtitle}. ${moneyShort(t.amount)} ${t.caption}`}
                                >
                                    <View style={[styles.avatar, { backgroundColor: T.avatarBg }]}>
                                        {closed ? (
                                            <Ionicons name="checkmark" size={16} color={T.avatarFg} />
                                        ) : (
                                            <Text style={[typography.footnoteEmphasized, { color: T.avatarFg }]}>{initials(l.other.name)}</Text>
                                        )}
                                    </View>
                                    <View style={{ flex: 1, minWidth: 0 }}>
                                        <Text style={[typography.body, { color: T.text }]} numberOfLines={1}>
                                            {t.title}
                                        </Text>
                                        <Text style={[typography.footnote, { color: T.muted }]} numberOfLines={2}>
                                            {t.subtitle}
                                        </Text>
                                    </View>
                                    <View style={styles.right}>
                                        <Text style={[typography.body, styles.num, { color: amountColor }]}>{moneyShort(t.amount)}</Text>
                                        <Text style={[typography.caption1, { color: T.muted }]}>{t.caption}</Text>
                                    </View>
                                    <Ionicons name="chevron-forward" size={16} color={T.muted} style={{ marginLeft: 2 }} />
                                </Pressable>
                            </View>
                        );
                    })}

                    {!rows.length ? (
                        <Text style={[typography.footnote, styles.empty, { color: T.muted }]}>
                            Lent someone money, or borrowed some? Keep track of it here. It's separate from who owes whom.
                        </Text>
                    ) : null}

                    <View style={[styles.sep, { backgroundColor: T.sep }]} />
                    <Pressable onPress={() => setAddOpen(true)} style={({ pressed }) => [styles.add, { opacity: pressed ? 0.6 : 1 }]} accessibilityRole="button">
                        <Ionicons name="add" size={20} color={T.accent} />
                        <Text style={[typography.bodyEmphasized, { color: T.accent }]}>Add a loan</Text>
                    </Pressable>

                    <AddLoanModal open={addOpen} onClose={() => setAddOpen(false)} housemates={housemates} loan={null} />
                    <LoanSheet loan={open} housemates={housemates} onClose={() => setOpenId(null)} />
                </View>
            )}
        </>
    );
}

/** What's still to be paid back on the open loans (dollars) */
function sumLeft(loans: Loan[]) {
    return loans.filter(isOpen).reduce((s, l) => s + (l.leftCents || 0), 0) / 100;
}

const AVATAR = 32;

const styles = StyleSheet.create({
    card: { borderRadius: 16, paddingHorizontal: 16, overflow: "hidden" },
    hero: { paddingVertical: 14 },
    heroValue: { fontSize: 28, lineHeight: 34, fontWeight: "700", fontVariant: ["tabular-nums"] },
    sep: { height: StyleSheet.hairlineWidth },
    insetSep: { height: StyleSheet.hairlineWidth, marginLeft: AVATAR + 12 },
    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
    avatar: { width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, alignItems: "center", justifyContent: "center" },
    right: { alignItems: "flex-end" },
    num: { fontVariant: ["tabular-nums"] },
    empty: { paddingTop: 14, paddingBottom: 12 },
    add: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 48 },
});
