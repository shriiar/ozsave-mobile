// src/modules/cost/AddCostModal.tsx
//
// Add cost / Review receipt form, iOS "grouped" style:
//   grey page  ->  white cards  ->  plain rows (no boxed inputs)
// Whoever holds the receipt paid for it, so Date + Paid by are set once at the top.
// Shared by lives on every item: not everyone shares everything (rice for all, eggs for two).
import React, { useMemo, useRef, useState } from "react";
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
    Keyboard,
    ActivityIndicator,
    ActionSheetIOS,
    Alert,
    Switch,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { GlassView } from "../../components/Glass";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
    Easing,
    FadeIn,
    FadeInDown,
    FadeOut,
    LinearTransition,
    LayoutAnimationConfig,
    useAnimatedStyle,
    useSharedValue,
    withTiming,
} from "react-native-reanimated";
import DateTimePicker, { DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { useTheme } from "../../context/ThemeContext";
import { useAuth } from "../../context/AuthContext";
import { useAddCost } from "./hooks/useCostApi";
import { typography } from "../../theme/typography";
import { accentAlpha, accentColor } from "../../theme/accent";
import type { ParsedReceipt } from "../receipt/types";
import { useReceiptScan, ReceiptScanSource } from "../receipt/useReceiptScan";
import { useShowScanModel } from "../receipt/useShowScanModel";
import { matchNames, useCostNames, type CostName } from "../spending/api";

/** `left`: on an old cost but no longer in the house (shown as "Ben (left)"). */
type Member = { _id: string; name: string; email: string; left?: boolean };

type ItemForm = {
    key: string;
    name: string;
    amount: string;
    category: string;
    notes: string;
    expanded: boolean;
    sharedBy: string[];
};

type Props = { open: boolean; onClose: () => void };


const CATEGORY_OPTIONS = [
    { key: "groceries", label: "Groceries", icon: "cart-outline" },
    { key: "rent", label: "Rent", icon: "home-outline" },
    { key: "utilities", label: "Utilities", icon: "flash-outline" },
    { key: "transport", label: "Public Transport", icon: "bus-outline" },
    { key: "private_transport", label: "Private Transport", icon: "car-outline" },
    { key: "eating_out", label: "Eating out", icon: "restaurant-outline" },
    { key: "shopping", label: "Shopping", icon: "bag-outline" },
    { key: "health", label: "Health", icon: "medkit-outline" },
    { key: "entertainment", label: "Entertainment", icon: "film-outline" },
    { key: "education", label: "Education", icon: "school-outline" },
    { key: "subscriptions", label: "Subscriptions", icon: "repeat-outline" },
    { key: "personal_care", label: "Personal Care", icon: "sparkles-outline" },
    { key: "insurance", label: "Insurance", icon: "shield-checkmark-outline" },
    { key: "travel", label: "Travel/Holidays", icon: "airplane-outline" },
    { key: "other", label: "Other", icon: "ellipsis-horizontal-circle-outline" },
] as const;

/* ---------------- helpers ----------------
 * The helpers, building blocks and styles marked `export` are shared with EditCostModal,
 * so editing a cost looks and behaves exactly like adding one.
 */

export function ymdFromDate(d: Date) {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
}

export function ymdToday() {
    return ymdFromDate(new Date());
}

function dateFromYmd(ymd: string) {
    const [y, m, d] = ymd.split("-").map((x) => Number(x));
    if (!y || !m || !d) return new Date();
    return new Date(y, m - 1, d);
}

export function prettyDate(ymd: string) {
    return dateFromYmd(ymd).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function initials(name?: string) {
    const s = (name ?? "").trim();
    if (!s) return "?";
    return s.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
}

function firstName(name?: string) {
    return (name ?? "").trim().split(/\s+/)[0] || "Member";
}

let keySeq = 0;
const nextKey = () => `item-${Date.now()}-${keySeq++}`;

function money(n: number) {
    return `$${n.toFixed(2)}`;
}

/* ---------------- theme ---------------- */

export function useTokens(isDark: boolean) {
    return useMemo(
        () => ({
            page: isDark ? "#000000" : "#F2F2F7",
            card: isDark ? "#1C1C1E" : "#FFFFFF",
            separator: isDark ? "rgba(84,84,88,0.55)" : "rgba(60,60,67,0.14)",
            text: isDark ? "rgba(255,255,255,0.92)" : "#0F172A",
            muted: isDark ? "rgba(235,235,245,0.55)" : "#6B7280",
            placeholder: isDark ? "rgba(235,235,245,0.30)" : "rgba(60,60,67,0.30)",
            chip: isDark ? "rgba(255,255,255,0.08)" : "#F2F2F7",
            accent: accentColor(isDark),
            accentSoft: isDark ? accentAlpha(true, 0.2) : accentAlpha(false, 0.14),
            accentAvatar: isDark ? accentAlpha(true, 0.3) : accentAlpha(false, 0.22),
            danger: isDark ? "#FF6961" : "#D70015",
            dangerSoft: isDark ? "rgba(255,105,97,0.45)" : "rgba(215,0,21,0.35)",
            warnBg: isDark ? "rgba(255,159,10,0.14)" : "rgba(255,149,0,0.10)",
            warnText: isDark ? "#FFD60A" : "#B45309",
        }),
        [isDark]
    );
}
export type Tokens = ReturnType<typeof useTokens>;

/* ---------------- small building blocks ---------------- */

export function SectionHeader({ title, right, T }: { title: string; right?: React.ReactNode; T: Tokens }) {
    return (
        <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: T.muted }]}>{title}</Text>
            {right}
        </View>
    );
}

export function Separator({ T, inset = 16 }: { T: Tokens; inset?: number }) {
    return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: T.separator, marginLeft: inset }} />;
}

/** Initials + first name; orange when selected. */
export function MemberChip({
    member,
    selected,
    onPress,
    disabled,
    T,
}: {
    member: Member;
    selected: boolean;
    onPress: () => void;
    disabled: boolean;
    T: Tokens;
}) {
    return (
        <Pressable
            disabled={disabled}
            onPress={onPress}
            style={({ pressed }) => [
                styles.memberChip,
                // Soft orange like the category pill: tinted background, no outline
                { backgroundColor: selected ? T.accentSoft : T.chip, opacity: pressed ? 0.75 : 1 },
            ]}
        >
            <View style={[styles.memberAvatar, { backgroundColor: selected ? T.accentAvatar : T.separator }]}>
                <Text style={{ color: selected ? T.accent : T.text, fontSize: 10, fontWeight: "700" }}>
                    {initials(member.name)}
                </Text>
            </View>
            <Text style={[typography.footnoteEmphasized, { color: selected ? T.accent : T.text }]}>
                {firstName(member.name)}
                {member.left ? <Text style={{ fontWeight: "400" }}> (left)</Text> : null}
            </Text>
        </Pressable>
    );
}

/** Red message shown right under the field it belongs to. */
export function FieldError({ message, T, style }: { message?: string; T: Tokens; style?: any }) {
    if (!message) return null;
    return (
        <View style={[styles.fieldError, style]}>
            <Ionicons name="alert-circle" size={13} color={T.danger} />
            <Text style={[typography.caption1, { color: T.danger, flex: 1 }]}>{message}</Text>
        </View>
    );
}

type ItemErrors = { name?: string; amount?: string; category?: string; sharedBy?: string };
type FormErrors = { paidBy?: string; sharedBy?: string; items: Record<string, ItemErrors>; count: number };

/** Gap between each part of the form appearing after a scan. Slow on purpose for now, to judge the effect. */
const REVEAL_STEP_MS = 450;
/** How each part eases in when it appears (receipt card, each scanned item, a new item). */
const EASE = Easing.inOut(Easing.ease);
const ENTER_MS = 380;

/** Items that appear one at a time after a scan; any beyond this appear together (they're below the screen). */
const ITEMS_ONE_BY_ONE = 10;

/**
 * Slides its content open/closed (height + fade) with an ease-in-out curve, so things below glide instead of jumping.
 * The content stays mounted and is measured off-screen, so it opens to exactly its own height.
 */
export function Expandable({ open, children }: { open: boolean; children: React.ReactNode }) {
    const height = useSharedValue(0);
    const progress = useSharedValue(open ? 1 : 0);

    React.useEffect(() => {
        progress.value = withTiming(open ? 1 : 0, { duration: 280, easing: Easing.inOut(Easing.ease) });
    }, [open, progress]);

    const style = useAnimatedStyle(() => ({
        height: height.value * progress.value,
        opacity: progress.value,
    }));

    return (
        <Animated.View style={[styles.expandable, style]} pointerEvents={open ? "auto" : "none"}>
            <View style={styles.expandableInner} onLayout={(e) => (height.value = e.nativeEvent.layout.height)}>
                {children}
            </View>
        </Animated.View>
    );
}

/**
 * One line of people chips that you swipe sideways (Paid by, Shared by).
 * When names are hidden off an edge, that edge fades out, and the right edge shows a small arrow.
 */
export function ChipSlider({ children, T, style }: { children: React.ReactNode; T: Tokens; style?: object }) {
    const [viewW, setViewW] = useState(0);
    const [contentW, setContentW] = useState(0);
    const [x, setX] = useState(0);
    const overflow = contentW - viewW > 1;
    const moreLeft = overflow && x > 4;
    const moreRight = overflow && x < contentW - viewW - 4;
    const clear = T.card + "00"; // same colour as the card, fully see-through

    return (
        <View style={[styles.chipSlider, style]}>
            <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                scrollEventThrottle={32}
                onLayout={(e) => setViewW(e.nativeEvent.layout.width)}
                onContentSizeChange={(w) => setContentW(w)}
                onScroll={(e) => setX(e.nativeEvent.contentOffset.x)}
                contentContainerStyle={styles.chipSliderContent}
            >
                {children}
            </ScrollView>
            {moreLeft ? (
                <LinearGradient
                    pointerEvents="none"
                    colors={[T.card, clear]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={[styles.sliderFade, { left: 0 }]}
                />
            ) : null}
            {moreRight ? (
                <LinearGradient
                    pointerEvents="none"
                    colors={[clear, T.card, T.card]}
                    locations={[0, 0.55, 1]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={[styles.sliderFade, styles.sliderFadeRight]}
                >
                    <Ionicons name="chevron-forward" size={16} color={T.muted} />
                </LinearGradient>
            ) : null}
        </View>
    );
}

/**
 * "Split with housemates": off (the default) keeps a cost or bill just yours, and housemates don't see it.
 * On opens "Paid by" and "Shared by" below it.
 */
export function ShareSwitchRow({
    value,
    onChange,
    disabled,
    T,
}: {
    value: boolean;
    onChange: (on: boolean) => void;
    disabled: boolean;
    T: Tokens;
}) {
    return (
        <View style={styles.row}>
            <View style={[styles.rowValue, { flex: 1 }]}>
                <Ionicons name="people-outline" size={18} color={value ? T.accent : T.muted} />
                <Text style={[styles.rowLabel, { color: T.text }]}>Split with housemates</Text>
            </View>
            <Switch value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: T.accent, false: undefined }} />
        </View>
    );
}

/** The line under the share switch: what "off" means, or an example of splitting. */
export function ShareHint({
    shared,
    what,
    unsharing,
    T,
}: {
    shared: boolean;
    what: "cost" | "bill";
    /** Editing one that's split now, with the switch turned off */
    unsharing?: boolean;
    T: Tokens;
}) {
    return (
        <View style={styles.soloHint}>
            <Ionicons name={shared ? "people-outline" : "lock-closed-outline"} size={14} color={unsharing ? T.danger : T.muted} />
            <Text style={[typography.footnote, { color: unsharing ? T.danger : T.muted, flex: 1 }]}>
                {shared
                    ? `Pick who paid and who it’s for. Like Netflix for 4 people: it’s split 4 ways, and everyone owes the payer their share.`
                    : unsharing
                      ? `Saving makes this ${what} just yours: it comes off your housemates’ lists and balances.`
                      : `Just yours. Housemates won’t see this ${what}, and it doesn’t change anyone’s balance.`}
            </Text>
        </View>
    );
}

export function PaidByRow({
    members,
    paidBy,
    onPaidBy,
    error,
    disabled,
    T,
}: {
    members: Member[];
    paidBy: string;
    onPaidBy: (id: string) => void;
    error?: string;
    disabled: boolean;
    T: Tokens;
}) {
    return (
        <View style={styles.rowBlock}>
            <Text style={[styles.rowLabel, { color: T.text }]}>Paid by</Text>
            <ChipSlider T={T} style={{ marginTop: 10 }}>
                {members.map((m) => (
                    <MemberChip
                        key={`paid-${m._id}`}
                        member={m}
                        selected={paidBy === m._id}
                        onPress={() => onPaidBy(m._id)}
                        disabled={disabled}
                        T={T}
                    />
                ))}
            </ChipSlider>
            <FieldError message={error} T={T} style={{ paddingHorizontal: 0, paddingBottom: 0 }} />
        </View>
    );
}

/** Per-item "Shared by": tap people in/out; "Everyone" is a shortcut. */
export function SharedByRow({
    members,
    sharedBy,
    onToggle,
    onEveryone,
    error,
    disabled,
    T,
}: {
    members: Member[];
    sharedBy: string[];
    onToggle: (id: string) => void;
    onEveryone: () => void;
    error?: string;
    disabled: boolean;
    T: Tokens;
}) {
    const everyone = members.length > 0 && members.every((m) => sharedBy.includes(m._id));
    return (
        <View style={styles.sharedRow}>
            <View style={styles.rowBetween}>
                <Text style={[typography.footnote, { color: sharedBy.length ? T.muted : T.danger }]}>
                    {sharedBy.length === 0
                        ? "Shared by nobody yet"
                        : everyone
                          ? "Shared by everyone"
                          : `Shared by ${sharedBy.length} of ${members.length}`}
                </Text>
                {!everyone ? (
                    <Pressable disabled={disabled} onPress={onEveryone} hitSlop={8}>
                        <Text style={[typography.footnoteEmphasized, { color: T.accent }]}>Everyone</Text>
                    </Pressable>
                ) : null}
            </View>
            {/* One line you swipe sideways, so a big house doesn't stack chips over 2-3 lines per item */}
            <ChipSlider T={T} style={{ marginTop: 8 }}>
                {members.map((m) => (
                    <MemberChip
                        key={`shared-${m._id}`}
                        member={m}
                        selected={sharedBy.includes(m._id)}
                        onPress={() => onToggle(m._id)}
                        disabled={disabled}
                        T={T}
                    />
                ))}
            </ChipSlider>
            <FieldError message={error} T={T} style={{ paddingHorizontal: 0, paddingBottom: 0 }} />
        </View>
    );
}

/** Date row: label left, value right; iOS shows a calendar sheet, Android the system dialog. */
export function DateRow({
    valueYmd,
    onChangeYmd,
    disabled,
    isDark,
    T,
    label = "Date",
    minimumYmd,
    maximumYmd,
}: {
    label?: string;
    /** Earliest date the picker allows (YYYY-MM-DD) */
    minimumYmd?: string;
    /** Latest date the picker allows (YYYY-MM-DD) */
    maximumYmd?: string;
    valueYmd: string;
    onChangeYmd: (v: string) => void;
    disabled: boolean;
    isDark: boolean;
    T: Tokens;
}) {
    const [show, setShow] = useState(false);
    const valueDate = useMemo(() => dateFromYmd(valueYmd), [valueYmd]);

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
                style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
            >
                <Text style={[styles.rowLabel, { color: T.text }]}>{label}</Text>
                <View style={styles.rowValue}>
                    <Text style={[typography.body, { color: T.muted }]}>{prettyDate(valueYmd)}</Text>
                    <Ionicons name="chevron-forward" size={16} color={T.placeholder} />
                </View>
            </Pressable>

            {show ? (
                Platform.OS === "ios" ? (
                    <Modal transparent animationType="fade" onRequestClose={() => setShow(false)}>
                        <Pressable style={styles.sheetBackdrop} onPress={() => setShow(false)}>
                            <Pressable style={[styles.sheet, { backgroundColor: T.card }]} onPress={() => {}}>
                                <DateTimePicker
                                    value={valueDate}
                                    mode="date"
                                    display="inline"
                                    minimumDate={minimumYmd ? dateFromYmd(minimumYmd) : undefined}
                                    maximumDate={maximumYmd ? dateFromYmd(maximumYmd) : undefined}
                                    accentColor={T.accent}
                                    onChange={onChange}
                                    themeVariant={isDark ? "dark" : "light"}
                                />
                                <Pressable
                                    onPress={() => setShow(false)}
                                    style={({ pressed }) => [styles.sheetDone, { backgroundColor: T.accent, opacity: pressed ? 0.85 : 1 }]}
                                >
                                    <Text style={[typography.subheadlineEmphasized, { color: "#fff" }]}>Done</Text>
                                </Pressable>
                            </Pressable>
                        </Pressable>
                    </Modal>
                ) : (
                    <DateTimePicker
                        value={valueDate}
                        mode="date"
                        display="default"
                        minimumDate={minimumYmd ? dateFromYmd(minimumYmd) : undefined}
                                    maximumDate={maximumYmd ? dateFromYmd(maximumYmd) : undefined}
                        onChange={onChange}
                    />
                )
            ) : null}
        </>
    );
}

/** Names used before that match what's being typed: tap one to fill the name and its usual category */
function NameHints({ hints, onPick, T }: { hints: CostName[]; onPick: (h: CostName) => void; T: Tokens }) {
    if (!hints.length) return null;
    return (
        <View style={styles.hints}>
            {hints.map((h) => {
                const cat = CATEGORY_OPTIONS.find((c) => c.key === h.category);
                return (
                    <Pressable
                        key={h.name}
                        onPress={() => onPick(h)}
                        style={({ pressed }) => [styles.hint, { backgroundColor: T.chip, opacity: pressed ? 0.7 : 1 }]}
                        accessibilityRole="button"
                        accessibilityLabel={cat ? `${h.name}, ${cat.label}` : h.name}
                    >
                        {cat ? <Ionicons name={cat.icon as any} size={13} color={T.muted} /> : null}
                        <Text style={[typography.footnoteEmphasized, { color: T.text }]} numberOfLines={1}>
                            {h.name}
                        </Text>
                        {cat ? (
                            <Text style={[typography.footnote, { color: T.muted }]} numberOfLines={1}>
                                {cat.label}
                            </Text>
                        ) : null}
                    </Pressable>
                );
            })}
        </View>
    );
}

/** Category as a compact pill that opens a list (no wheel that hijacks scrolling). */
export function CategoryPill({
    value,
    onChange,
    disabled,
    T,
}: {
    value: string;
    onChange: (v: string) => void;
    disabled: boolean;
    T: Tokens;
}) {
    const [open, setOpen] = useState(false);
    const current = CATEGORY_OPTIONS.find((c) => c.key === value);

    return (
        <>
            <Pressable
                disabled={disabled}
                onPress={() => setOpen(true)}
                style={({ pressed }) => [
                    styles.categoryPill,
                    { backgroundColor: current ? T.chip : T.accentSoft, opacity: pressed ? 0.7 : 1 },
                ]}
            >
                <Ionicons name={(current?.icon ?? "pricetag-outline") as any} size={14} color={current ? T.text : T.accent} />
                <Text style={[typography.footnoteEmphasized, { color: current ? T.text : T.accent }]}>
                    {current?.label ?? "Category"}
                </Text>
                <Ionicons name="chevron-down" size={12} color={current ? T.muted : T.accent} />
            </Pressable>

            <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
                <Pressable style={styles.sheetBackdrop} onPress={() => setOpen(false)}>
                    <Pressable style={[styles.sheet, { backgroundColor: T.card, paddingVertical: 6 }]} onPress={() => {}}>
                        <Text style={[typography.footnoteEmphasized, { color: T.muted, paddingHorizontal: 16, paddingVertical: 10 }]}>
                            CATEGORY
                        </Text>
                        <ScrollView style={{ maxHeight: 440 }}>
                            {CATEGORY_OPTIONS.map((c, i) => {
                                const active = c.key === value;
                                return (
                                    <View key={c.key}>
                                        {i > 0 ? <Separator T={T} inset={48} /> : null}
                                        <Pressable
                                            onPress={() => {
                                                onChange(c.key);
                                                setOpen(false);
                                            }}
                                            style={({ pressed }) => [styles.listRow, { opacity: pressed ? 0.6 : 1 }]}
                                        >
                                            <Ionicons name={c.icon as any} size={18} color={active ? T.accent : T.muted} />
                                            <Text style={[typography.body, { color: T.text, flex: 1 }]}>{c.label}</Text>
                                            {active ? <Ionicons name="checkmark" size={18} color={T.accent} /> : null}
                                        </Pressable>
                                    </View>
                                );
                            })}
                        </ScrollView>
                    </Pressable>
                </Pressable>
            </Modal>
        </>
    );
}

/* ---------------- main ---------------- */

export default function AddCostModal({ open, onClose }: Props) {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";
    const T = useTokens(isDark);
    const { user } = useAuth();

    const members: Member[] = useMemo(() => ((user as any)?.house?.members ?? []) as Member[], [user]);
    const currentUserId = (user as any)?._id as string | undefined;
    const hasHouse = !!(user as any)?.house;
    /** Housemates to split with? Then "Split with housemates" is offered. */
    const canShare = members.length > 1;
    /** Off by default: most costs are just yours. On opens "Paid by" and "Shared by". */
    const [shared, setShared] = useState(false);
    /**
     * Just yours (no housemates, or not split): "Paid by" and "Shared by" are hidden and left out of the
     * request, and the server saves it as your own cost.
     */
    const solo = !canShare || !shared;
    const justMe = (): string[] => (currentUserId ? [currentUserId] : []);
    const everyone = (): string[] => members.map((m) => m._id);
    /** Who shares every item (the "Shared by" under WHO PAYS) */
    const [sharedAll, setSharedAll] = useState<string[]>(everyone);
    /** A receipt split item by item: each item card gets its own "Shared by" */
    const [perItem, setPerItem] = useState(false);
    /** New items: shared like the rest when split, else just you */
    const defaultSharedBy = (): string[] => (shared ? sharedAll : justMe());

    const makeItem = (patch: Partial<ItemForm> = {}): ItemForm => ({
        key: nextKey(),
        name: "",
        amount: "",
        category: "",
        notes: "",
        expanded: false,
        sharedBy: defaultSharedBy(),
        ...patch,
    });

    // Whole-receipt details: one date, one payer
    const [date, setDate] = useState(ymdToday());
    const [paidBy, setPaidBy] = useState(currentUserId ?? "");

    const [items, setItems] = useState<ItemForm[]>([makeItem()]);
    const [receipt, setReceipt] = useState<ParsedReceipt | null>(null);
    // `scan`: a scan problem, shown under the scan / receipt card where the user just tapped
    const [error, setError] = useState<{ title: string; message: string; scan?: boolean } | null>(null);
    /** Field errors stay hidden until the first Save press, then update live as fields are fixed. */
    const [showErrors, setShowErrors] = useState(false);
    const scrollRef = useRef<ScrollView>(null);
    const fieldY = useRef<Record<string, number>>({}); // y of each card inside the scroll content

    const add = useAddCost();
    /** Names used before, offered under the item being typed ("ub" → Uber Eats · Eating out) */
    const costNames = useCostNames(open);
    const [typingKey, setTypingKey] = useState<string | null>(null);
    const saving = add.isPending;
    const receiptScan = useReceiptScan();
    /** Test builds: name the model that read the receipt */
    const showModel = useShowScanModel();
    const scanning = receiptScan.busy;
    /** Scanned cards are added one at a time, like the cost list loading. Save waits until they're all in. */
    const revealTimer = useRef<ReturnType<typeof setInterval> | null>(null);
    /**
     * After a scan the items come in one step at a time; null = everything shown.
     * Step 0: receipt card (date and paid by just update); step 1, 2, ...: one more item each.
     */
    const [revealStep, setRevealStep] = useState<number | null>(null);
    const revealing = revealStep !== null;
    const showsStep = (step: number) => revealStep === null || revealStep >= step;
    const busy = saving || scanning || revealing;

    React.useEffect(() => {
        if (!open) return;
        setDate(ymdToday());
        setPaidBy(currentUserId ?? "");
        setShared(false);
        setSharedAll(everyone());
        setPerItem(false);
        setItems([makeItem({ sharedBy: justMe() })]);
        stopReveal();
        setReceipt(null);
        setError(null);
        setShowErrors(false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const total = items.reduce((sum, it) => sum + (Number(it.amount) || 0), 0);
    /** Scanned receipt: what the items (as edited) plus discounts and fees come to, against the printed total */
    const receiptGap = (() => {
        if (!receipt || receipt.total === null) return null;
        const counted = Math.round((total + receipt.adjustments.reduce((s, a) => s + a.amount, 0)) * 100) / 100;
        return Math.abs(receipt.total - counted) > 0.02 ? { counted, total: receipt.total } : null;
    })();

    /** Anything typed, picked or scanned? Then closing needs a confirm (they'd need to scan again). */
    const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));
    const dirty =
        !!receipt ||
        items.length > 1 ||
        date !== ymdToday() ||
        paidBy !== (currentUserId ?? "") ||
        (shared && (perItem || !sameIds(sharedAll, everyone()))) ||
        items.some((it) => !!it.name.trim() || !!it.amount || !!it.category || !!it.notes.trim());

    /** X button, swipe down (when dirty) and Android back all come through here. */
    function requestClose() {
        if (busy) return;
        if (!dirty) {
            onClose();
            return;
        }
        Alert.alert(
            "Close without saving?",
            receipt
                ? "The scanned items will be lost and you’ll need to scan the receipt again."
                : "What you’ve entered will be lost.",
            [
                { text: "Cancel", style: "cancel" },
                { text: "Close", style: "destructive", onPress: onClose },
            ]
        );
    }

    /* ---- items ---- */
    function updateItem(key: string, patch: Partial<ItemForm>) {
        setItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...patch } : it)));
    }
    function addItem() {
        setItems((prev) => [...prev, makeItem()]);
    }
    function removeItem(key: string) {
        setItems((prev) => (prev.length <= 1 ? prev : prev.filter((it) => it.key !== key)));
    }
    /**
     * Deleting: the card fades out and everything below glides up. The glide is only switched on for the
     * moment of a delete, so it never fights the notes field's own open/close animation.
     */
    const [glide, setGlide] = useState(false);
    const glideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    React.useEffect(() => () => {
        if (glideTimer.current) clearTimeout(glideTimer.current);
    }, []);
    function deleteItemSmoothly(key: string) {
        setGlide(true);
        // Remove on the next frame, once the glide is switched on for the cards that stay.
        requestAnimationFrame(() => removeItem(key));
        if (glideTimer.current) clearTimeout(glideTimer.current);
        glideTimer.current = setTimeout(() => setGlide(false), ENTER_MS + 300);
    }
    const glideLayout = glide ? LinearTransition.duration(ENTER_MS).easing(EASE) : undefined;

    /** Trash button: ask first, naming the item, so a stray tap in a long receipt doesn't lose one. */
    function confirmRemoveItem(it: ItemForm, index: number) {
        const name = it.name.trim();
        const isEmpty = !name && !it.amount && !it.category && !it.notes.trim();
        if (isEmpty) {
            deleteItemSmoothly(it.key); // nothing typed in it, nothing to lose
            return;
        }
        const label = name ? `item ${index + 1} (${name})` : `item ${index + 1}`;
        Alert.alert(`Delete ${label}?`, "You can’t undo this.", [
            { text: "Cancel", style: "cancel" },
            { text: "Delete", style: "destructive", onPress: () => deleteItemSmoothly(it.key) },
        ]);
    }
    function toggleItemShared(key: string, memberId: string) {
        setItems((prev) =>
            prev.map((it) => {
                if (it.key !== key) return it;
                const has = it.sharedBy.includes(memberId);
                return { ...it, sharedBy: has ? it.sharedBy.filter((id) => id !== memberId) : [...it.sharedBy, memberId] };
            })
        );
    }
    /** Turning the split on starts with you paying and everyone sharing; off goes back to just you. */
    function setSharing(on: boolean) {
        setShared(on);
        setPaidBy(currentUserId ?? "");
        setSharedAll(everyone());
        setPerItem(false);
    }
    function toggleSharedAll(memberId: string) {
        setSharedAll((prev) => (prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]));
    }
    /** Item by item starts from the shared-by everyone already has, then each item can change */
    function setSplitPerItem(on: boolean) {
        setPerItem(on);
        if (on) setItems((prev) => prev.map((it) => ({ ...it, sharedBy: sharedAll })));
    }

    /* ---- receipt scanning ---- */
    function stopReveal() {
        if (revealTimer.current) clearInterval(revealTimer.current);
        revealTimer.current = null;
        setRevealStep(null);
    }
    React.useEffect(() => stopReveal, []); // clear the timer if the form unmounts

    function fillFromReceipt(parsed: ParsedReceipt) {
        stopReveal();
        const notes = parsed.store ? `${parsed.store} receipt` : "";
        const all = parsed.items.map((it) =>
            makeItem({ name: it.name, amount: it.amount.toFixed(2), category: it.category, notes })
        );
        setReceipt(parsed);
        if (parsed.date) setDate(parsed.date);
        setItems(all);

        // Receipt card now, then one item every REVEAL_STEP_MS. The first ITEMS_ONE_BY_ONE items get a step
        // each; the rest (off-screen anyway) come in with the last one.
        const lastStep = Math.min(all.length, ITEMS_ONE_BY_ONE);
        let step = 0;
        setRevealStep(step);
        revealTimer.current = setInterval(() => {
            step++;
            if (step > lastStep) stopReveal();
            else setRevealStep(step);
        }, REVEAL_STEP_MS);
    }

    /** `addTo`: the photo is the rest of a long receipt, joined to the one already scanned */
    async function runReceiptScan(source: ReceiptScanSource, addTo?: ParsedReceipt | null) {
        setError(null);
        try {
            const parsed = await receiptScan.scan(source, addTo);
            if (!parsed) return; // cancelled
            if (!parsed.items.length && !parsed.suggestions.length) {
                // The photo tip says why in plain words ("too dark", "not a receipt"...)
                const tip = parsed.photoTips[0];
                scrollRef.current?.scrollTo({ y: 0, animated: true });
                setError({
                    scan: true,
                    title: tip?.problem === "notReceipt" ? "Not a receipt" : "Nothing to scan",
                    message:
                        tip?.message ??
                        parsed.warnings[0] ??
                        "We couldn’t find anything bought in that photo. Scan a shopping receipt, or add the cost yourself.",
                });
                return;
            }
            scrollRef.current?.scrollTo({ y: 0, animated: false });
            fillFromReceipt(parsed);
        } catch (e: any) {
            scrollRef.current?.scrollTo({ y: 0, animated: true });
            setError({
                scan: true,
                title: e?.nothingToScan ? "Nothing to scan" : "Couldn’t scan receipt",
                message: e?.response?.data?.message || e?.message || "Please try again or add the cost manually.",
            });
        }
    }

    /** `addRest`: take a second picture of a long or cut-off receipt and join it to this one */
    async function openScanMenu(addRest = false) {
        const addTo = addRest ? receipt : null;
        const title = addRest ? "Add the rest of the receipt" : "Scan receipt";
        const message = addRest
            ? "Take a picture of the part that’s missing, with a few lines from the first picture."
            : "Lay it flat in good light, with just the items in the picture.";
        if (Platform.OS === "ios") {
            ActionSheetIOS.showActionSheetWithOptions(
                { title, message, options: ["Take photo", "Choose from gallery", "Cancel"], cancelButtonIndex: 2 },
                (i) => {
                    if (i === 0) runReceiptScan("camera", addTo);
                    if (i === 1) runReceiptScan("library", addTo);
                }
            );
            return;
        }
        Alert.alert(title, message, [
            { text: "Take photo", onPress: () => runReceiptScan("camera", addTo) },
            { text: "Choose from gallery", onPress: () => runReceiptScan("library", addTo) },
            { text: "Cancel", style: "cancel" },
        ]);
    }

    /** "+ Add" on a suggestion: it becomes an item like the others, and leaves the list */
    function addSuggestion(index: number) {
        if (!receipt) return;
        const s = receipt.suggestions[index];
        if (!s) return;
        const notes = receipt.store ? `${receipt.store} receipt` : "";
        setItems((prev) => [
            ...prev.filter((it) => it.name.trim() || it.amount),
            makeItem({ name: s.name, amount: s.amount.toFixed(2), category: s.category, notes }),
        ]);
        setReceipt({ ...receipt, suggestions: receipt.suggestions.filter((_, i) => i !== index) });
    }

    /* ---- validation ---- */
    function validate(): FormErrors {
        const result: FormErrors = { items: {}, count: 0 };
        if (!solo && !paidBy) {
            result.paidBy = "Choose who paid.";
            result.count++;
        }
        if (!solo && !perItem && !sharedAll.length) {
            result.sharedBy = "Choose at least 1 person.";
            result.count++;
        }
        for (const it of items) {
            const e: ItemErrors = {};
            const name = it.name.trim();
            if (!name) e.name = "Name is required.";
            else if (name.length < 3) e.name = "Name needs at least 3 characters.";
            else if (name.length > 20) e.name = "Name must be 20 characters or less.";
            if (!it.amount) e.amount = "Amount is required.";
            else if (!(Number(it.amount) > 0)) e.amount = "Amount must be more than $0.";
            if (!it.category) e.category = "Choose a category.";
            if (!solo && perItem && !it.sharedBy.length) e.sharedBy = "Choose at least 1 person.";
            const n = Object.keys(e).length;
            if (n) {
                result.items[it.key] = e;
                result.count += n;
            }
        }
        return result;
    }

    const errors = validate();
    const shown: FormErrors = showErrors ? errors : { items: {}, count: 0 };

    /** Bring the first problem into view (matters on long receipts). */
    function scrollToFirstError(e: FormErrors) {
        const key = e.paidBy || e.sharedBy ? "split" : items.find((it) => e.items[it.key])?.key;
        const y = key ? fieldY.current[key] : undefined;
        if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, y - 40), animated: true });
    }

    /* ---- save ---- */
    function buildPayload() {
        const costs = items.map((it) => ({
            name: it.name.trim(),
            amount: Number(it.amount),
            category: it.category,
            ...(solo ? {} : { paidBy, sharedBy: perItem ? it.sharedBy : sharedAll }),
            date: new Date(date).toISOString(),
            notes: it.notes.trim() || undefined,
        }));
        // Backend rule: categorized=false means exactly one item.
        return { categorized: costs.length > 1, costs };
    }

    function handleSave() {
        setError(null);
        const e = validate();
        if (e.count) {
            setShowErrors(true);
            scrollToFirstError(e);
            return;
        }
        add.mutate(buildPayload() as any, {
            onSuccess: () => onClose(),
            onError: (err: any) =>
                setError({ title: "Can’t save", message: err?.response?.data?.message || err?.message || "Failed to save cost" }),
        });
    }

    /* ---- render ---- */
    return (
        <Modal visible={open} animationType="slide" presentationStyle="pageSheet"
            // Empty form: normal swipe-to-close. Filled form: iOS holds the sheet and we ask first.
            allowSwipeDismissal={!dirty && !busy}
            onRequestClose={requestClose}
        >
            <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
                <View style={[styles.modal, { backgroundColor: T.page }]}>
                    {/* Header */}
                    <View style={styles.header}>
                        <Pressable onPress={requestClose} disabled={busy} hitSlop={10}>
                            <GlassView isInteractive={!busy} colorScheme={isDark ? "dark" : "light"} style={styles.closeBtn}>
                                <Ionicons name="close" size={18} color={T.text} />
                            </GlassView>
                        </Pressable>

                        <Text style={[typography.headline, { color: T.text }]}>{receipt ? "Review receipt" : "Add cost"}</Text>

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

                    <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                    {/* Opening the form shows everything at once; only parts added later (scan, Add item) ease in */}
                    <LayoutAnimationConfig skipEntering>
                        {/* Scan / receipt summary (step 1 after a scan) */}
                        {receipt ? (
                            <Animated.View entering={FadeIn.duration(ENTER_MS).easing(EASE)} style={[styles.card, { backgroundColor: T.card }]}>
                                <View style={styles.row}>
                                    <View style={{ flex: 1 }}>
                                        <Text style={[typography.bodyEmphasized, { color: T.text }]} numberOfLines={1}>
                                            {receipt.store || "Scanned receipt"}
                                        </Text>
                                        <Text style={[typography.footnote, { color: T.muted, marginTop: 2 }]}>
                                            {items.length} item{items.length === 1 ? "" : "s"}
                                            {receipt.total !== null ? ` · receipt total ${money(receipt.total)}` : ""}
                                        </Text>
                                        {showModel && receipt.debugNote ? (
                                            <Text style={[typography.caption1, { color: T.muted, marginTop: 4 }]}>{receipt.debugNote}</Text>
                                        ) : null}
                                    </View>
                                    <Pressable disabled={busy} onPress={() => openScanMenu()} hitSlop={8}>
                                        <Text style={[typography.subheadlineEmphasized, { color: T.accent }]}>Rescan</Text>
                                    </Pressable>
                                </View>
                                {receipt.adjustments.map((adj, i) => (
                                    <View key={`adj-${i}`}>
                                        <Separator T={T} />
                                        <View style={styles.row}>
                                            <Text style={[typography.subheadline, { color: T.text, flex: 1 }]}>{adj.label}</Text>
                                            <Text style={[typography.subheadline, { color: T.muted }]}>
                                                {adj.amount < 0 ? "−" : "+"}
                                                {money(Math.abs(adj.amount))}
                                            </Text>
                                        </View>
                                    </View>
                                ))}
                                {receipt.adjustments.length ? (
                                    <Text style={[typography.caption1, { color: T.muted, paddingHorizontal: 16, paddingBottom: 12 }]}>
                                        Discounts and surcharges aren’t saved as items. Adjust an item if you want them split.
                                    </Text>
                                ) : null}
                                {/* Photo tips: a Retake (or Add the rest) when the photo stopped us reading it;
                                    a quiet grey line when it still read fine */}
                                {receipt.photoTips.map((tip) =>
                                    tip.severity === "retake" ? (
                                        <View key={`tip-${tip.problem}`} style={[styles.warning, { backgroundColor: T.warnBg }]}>
                                            <Ionicons name="camera-outline" size={15} color={T.accent} />
                                            <View style={{ flex: 1 }}>
                                                <Text style={[typography.footnote, { color: T.warnText }]}>{tip.message}</Text>
                                                <Pressable
                                                    disabled={busy}
                                                    onPress={() => openScanMenu(!!tip.secondPhoto)}
                                                    hitSlop={8}
                                                    style={styles.tipButton}
                                                    accessibilityRole="button"
                                                >
                                                    <Text style={[typography.footnoteEmphasized, { color: T.accent }]}>
                                                        {tip.secondPhoto ? "Add the rest" : "Retake"}
                                                    </Text>
                                                </Pressable>
                                            </View>
                                        </View>
                                    ) : (
                                        <View key={`tip-${tip.problem}`} style={styles.tipNote}>
                                            <Ionicons name="camera-outline" size={13} color={T.muted} />
                                            <Text style={[typography.caption1, { color: T.muted, flex: 1 }]}>{tip.message}</Text>
                                        </View>
                                    )
                                )}
                                {/* The total check follows the items as they're edited or added */}
                                {receiptGap ? (
                                    <View style={[styles.warning, { backgroundColor: T.warnBg }]}>
                                        <Ionicons name="warning" size={14} color={T.accent} />
                                        <Text style={[typography.footnote, { color: T.warnText, flex: 1 }]}>
                                            {receiptGap.counted < receiptGap.total
                                                ? `The items come to ${money(receiptGap.counted)}, but the receipt total is ${money(receiptGap.total)}.`
                                                : `The items come to ${money(receiptGap.counted)}, more than the receipt total of ${money(receiptGap.total)}. Please check the amounts.`}
                                        </Text>
                                    </View>
                                ) : null}
                                {receipt.warnings
                                    .filter((w) => !w.startsWith("The items come to"))
                                    .map((w, i) => (
                                        <View key={`warn-${i}`} style={[styles.warning, { backgroundColor: T.warnBg }]}>
                                            <Ionicons name="warning" size={14} color={T.accent} />
                                            <Text style={[typography.footnote, { color: T.warnText, flex: 1 }]}>{w}</Text>
                                        </View>
                                    ))}
                                {/* Never guessed: things that might be on the receipt, for the user to add */}
                                {receipt.suggestions.length ? (
                                    <View style={{ paddingBottom: 6 }}>
                                        <Text style={[styles.sectionTitle, styles.suggestTitle, { color: T.muted }]}>MIGHT BE ON THE RECEIPT</Text>
                                        {receipt.suggestions.map((sg, i) => (
                                            <View key={`sg-${i}-${sg.name}`}>
                                                {i > 0 ? <Separator T={T} /> : null}
                                                <View style={styles.suggestRow}>
                                                    <View style={{ flex: 1 }}>
                                                        <View style={styles.rowValue}>
                                                            <Text style={[typography.subheadline, { color: T.text, flexShrink: 1 }]} numberOfLines={1}>
                                                                {sg.name}
                                                            </Text>
                                                            <Text style={[typography.subheadline, { color: T.muted }]}>{money(sg.amount)}</Text>
                                                        </View>
                                                        <Text style={[typography.caption1, { color: T.muted, marginTop: 2 }]}>{sg.why}</Text>
                                                    </View>
                                                    <Pressable
                                                        disabled={busy}
                                                        onPress={() => addSuggestion(i)}
                                                        hitSlop={8}
                                                        accessibilityRole="button"
                                                        accessibilityLabel={`Add ${sg.name}, ${money(sg.amount)}`}
                                                        style={({ pressed }) => [styles.suggestAdd, { backgroundColor: T.accentSoft, opacity: pressed ? 0.7 : 1 }]}
                                                    >
                                                        <Ionicons name="add" size={15} color={T.accent} />
                                                        <Text style={[typography.subheadlineEmphasized, { color: T.accent }]}>Add</Text>
                                                    </Pressable>
                                                </View>
                                            </View>
                                        ))}
                                    </View>
                                ) : null}
                            </Animated.View>
                        ) : (
                            <Pressable
                                disabled={busy}
                                onPress={() => openScanMenu()}
                                accessibilityState={{ disabled: busy }}
                                style={({ pressed }) => [
                                    styles.card,
                                    styles.scanCard,
                                    { backgroundColor: T.card, opacity: pressed ? 0.8 : 1 },
                                ]}
                            >
                                <View style={[styles.scanIcon, { backgroundColor: T.accentSoft }]}>
                                    <Ionicons name="scan" size={20} color={T.accent} />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={[typography.bodyEmphasized, { color: T.text }]}>Scan receipt</Text>
                                    <Text style={[typography.footnote, { color: T.muted, marginTop: 2 }]}>
                                        Fill in items from a photo
                                    </Text>
                                </View>
                                <Ionicons name="chevron-forward" size={18} color={T.placeholder} />
                            </Pressable>
                        )}

                        {/* A scan that found nothing: right under the card the user tapped */}
                        {error?.scan ? (
                            <Animated.View entering={FadeIn.duration(ENTER_MS).easing(EASE)}>
                                <View style={[styles.card, styles.errorCard, { backgroundColor: T.card, borderColor: T.danger }]}>
                                    <Text style={[typography.subheadlineEmphasized, { color: T.danger }]}>{error.title}</Text>
                                    <Text style={[typography.footnote, { color: T.danger, marginTop: 4 }]}>{error.message}</Text>
                                </View>
                            </Animated.View>
                        ) : null}

                        {/* Whole receipt: the date (a scan fills it in) */}
                        <SectionHeader title={receipt ? "RECEIPT" : "DETAILS"} T={T} />
                        <View style={[styles.card, { backgroundColor: T.card }]}>
                            <DateRow valueYmd={date} onChangeYmd={setDate} disabled={busy} isDark={isDark} T={T} />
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
                                    onLayout={(ev) => (fieldY.current.split = ev.nativeEvent.layout.y)}
                                >
                                    <ShareSwitchRow value={shared} onChange={setSharing} disabled={busy} T={T} />
                                    <Expandable open={shared}>
                                        <Separator T={T} />
                                        <PaidByRow members={members} paidBy={paidBy} onPaidBy={setPaidBy} error={shown.paidBy} disabled={busy} T={T} />
                                        <Expandable open={!perItem}>
                                            <Separator T={T} />
                                            <SharedByRow
                                                members={members}
                                                sharedBy={sharedAll}
                                                onToggle={toggleSharedAll}
                                                onEveryone={() => setSharedAll(everyone())}
                                                error={shown.sharedBy}
                                                disabled={busy}
                                                T={T}
                                            />
                                        </Expandable>
                                        {/* A receipt with several items: let each item have its own people */}
                                        <Expandable open={items.length > 1}>
                                            <Separator T={T} />
                                            <View style={styles.row}>
                                                <Text style={[styles.rowLabel, { color: T.text, flex: 1 }]}>Split each item differently</Text>
                                                <Switch
                                                    value={perItem}
                                                    onValueChange={setSplitPerItem}
                                                    disabled={busy}
                                                    trackColor={{ true: T.accent, false: undefined }}
                                                />
                                            </View>
                                        </Expandable>
                                    </Expandable>
                                </View>
                                {shared && perItem ? (
                                    <View style={styles.soloHint}>
                                        <Ionicons name="list-outline" size={14} color={T.muted} />
                                        <Text style={[typography.footnote, { color: T.muted, flex: 1 }]}>
                                            Choose who shares each item below.
                                        </Text>
                                    </View>
                                ) : (
                                    <ShareHint shared={shared} what="cost" T={T} />
                                )}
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

                        {/* Items heading (always shown), then after a scan each item eases in one by one */}
                        <SectionHeader
                            title={items.length > 1 ? `ITEMS · ${items.length}` : "ITEM"}
                            right={<Text style={[typography.footnoteEmphasized, { color: T.text }]}>{money(total)}</Text>}
                            T={T}
                        />
                        {items.map((it, index) => {
                            if (!showsStep(1 + Math.min(index, ITEMS_ONE_BY_ONE - 1))) return null;
                            const itErr = shown.items[it.key] ?? {};
                            return (
                            <Animated.View
                                key={it.key}
                                entering={FadeInDown.duration(ENTER_MS).easing(EASE)}
                                exiting={FadeOut.duration(260).easing(EASE)}
                                layout={glideLayout}
                                style={[
                                    styles.card,
                                    { backgroundColor: T.card },
                                    Object.keys(itErr).length ? { borderWidth: 1, borderColor: T.dangerSoft } : null,
                                ]}
                                onLayout={(ev) => (fieldY.current[it.key] = ev.nativeEvent.layout.y)}
                            >
                                {/* Name + amount */}
                                <View style={styles.itemTop}>
                                    {items.length > 1 ? (
                                        <View style={[styles.badge, { backgroundColor: T.accentSoft }]}>
                                            <Text style={{ color: T.accent, fontWeight: "700", fontSize: 12 }}>{index + 1}</Text>
                                        </View>
                                    ) : null}
                                    <TextInput
                                        value={it.name}
                                        onChangeText={(v) => {
                                            updateItem(it.key, { name: v });
                                            setTypingKey(it.key);
                                        }}
                                        placeholder="What was it?"
                                        placeholderTextColor={itErr.name ? T.danger : T.placeholder}
                                        // Names are mostly shop names (Woolies, Guzman): autocorrect mangles them, and it
                                        // would overwrite a name picked from the hints below
                                        autoCorrect={false}
                                        maxLength={20}
                                        editable={!busy}
                                        style={[styles.nameInput, { color: T.text }]}
                                    />
                                    <View style={styles.amountWrap}>
                                        <Text style={[typography.body, { color: itErr.amount ? T.danger : it.amount ? T.text : T.placeholder }]}>$</Text>
                                        <TextInput
                                            value={it.amount}
                                            onChangeText={(v) => updateItem(it.key, { amount: v.replace(/[^0-9.]/g, "") })}
                                            placeholder="0.00"
                                            placeholderTextColor={itErr.amount ? T.danger : T.placeholder}
                                            keyboardType="decimal-pad"
                                            editable={!busy}
                                            style={[styles.amountInput, { color: T.text }]}
                                        />
                                    </View>
                                </View>
                                {typingKey === it.key && !busy ? (
                                    <NameHints
                                        hints={matchNames(costNames.data ?? [], it.name)}
                                        onPick={(h) => {
                                            // The name as they usually spell it, and its usual category unless one's chosen
                                            updateItem(it.key, { name: h.name.slice(0, 20), category: it.category || h.category });
                                            setTypingKey(null);
                                        }}
                                        T={T}
                                    />
                                ) : null}
                                {itErr.name || itErr.amount ? (
                                    <View style={{ paddingBottom: 10 }}>
                                        <FieldError message={itErr.name} T={T} style={{ paddingTop: 0, paddingBottom: 0 }} />
                                        <FieldError message={itErr.amount} T={T} style={{ paddingTop: 4, paddingBottom: 0 }} />
                                    </View>
                                ) : null}
                                <Separator T={T} />

                                {/* Who shares this item (only when splitting item by item) */}
                                {canShare ? (
                                    <Expandable open={shared && perItem}>
                                        <SharedByRow
                                            members={members}
                                            sharedBy={it.sharedBy}
                                            onToggle={(id) => toggleItemShared(it.key, id)}
                                            onEveryone={() => updateItem(it.key, { sharedBy: members.map((m) => m._id) })}
                                            error={itErr.sharedBy}
                                            disabled={busy}
                                            T={T}
                                        />
                                        <Separator T={T} />
                                    </Expandable>
                                ) : null}

                                {/* Category + actions */}
                                <View style={styles.itemBottom}>
                                    <CategoryPill value={it.category} onChange={(v) => updateItem(it.key, { category: v })} disabled={busy} T={T} />
                                    <View style={{ flex: 1 }} />
                                    {items.length > 1 ? (
                                        <Pressable disabled={busy} onPress={() => confirmRemoveItem(it, index)} hitSlop={8} style={styles.iconBtn}>
                                            <Ionicons name="trash-outline" size={18} color={T.danger} />
                                        </Pressable>
                                    ) : null}
                                    <Pressable
                                        disabled={busy}
                                        onPress={() => {
                                            if (it.expanded) Keyboard.dismiss(); // don't leave the keyboard up for a hidden notes field
                                            updateItem(it.key, { expanded: !it.expanded });
                                        }}
                                        hitSlop={8}
                                        style={styles.iconBtn}
                                    >
                                        <Ionicons name={it.expanded ? "chevron-up" : "ellipsis-horizontal"} size={18} color={T.muted} />
                                    </Pressable>
                                </View>
                                <FieldError message={itErr.category} T={T} style={{ paddingTop: 0 }} />

                                {/* Expanded: notes */}
                                <Expandable open={it.expanded}>
                                        <Separator T={T} />
                                        <TextInput
                                            value={it.notes}
                                            onChangeText={(v) => updateItem(it.key, { notes: v })}
                                            placeholder="Notes (optional)"
                                            placeholderTextColor={T.placeholder}
                                            multiline
                                            editable={!busy}
                                            style={[styles.notesInput, { color: T.text }]}
                                        />
                                </Expandable>
                            </Animated.View>
                            );
                        })}

                        {revealing ? null : (
                        <Animated.View layout={glideLayout}>
                        <Pressable
                            disabled={busy}
                            onPress={addItem}
                            style={({ pressed }) => [styles.addItem, { opacity: pressed ? 0.6 : 1 }]}
                        >
                            <Ionicons name="add-circle" size={20} color={T.accent} />
                            <Text style={[typography.bodyEmphasized, { color: T.accent }]}>Add item</Text>
                        </Pressable>
                        </Animated.View>
                        )}

                        {error && !error.scan ? (
                            <View style={[styles.card, styles.errorCard, { backgroundColor: T.card, borderColor: T.danger }]}>
                                <Text style={[typography.subheadlineEmphasized, { color: T.danger }]}>{error.title}</Text>
                                <Text style={[typography.footnote, { color: T.danger, marginTop: 4 }]}>{error.message}</Text>
                            </View>
                        ) : null}
                    </LayoutAnimationConfig>
                    </ScrollView>

                    {/* Scanning spinner: fades in, and fades out as the items start stacking in */}
                    {scanning ? (
                        <Animated.View
                            entering={FadeIn.duration(220).easing(EASE)}
                            exiting={FadeOut.duration(260).easing(EASE)}
                            style={styles.scanOverlay}
                        >
                            <View style={[styles.scanBox, { backgroundColor: T.card }]}>
                                <ActivityIndicator color={T.accent} size="large" />
                                <Text style={[typography.subheadlineEmphasized, { color: T.text, marginTop: 14 }]}>
                                    {receiptScan.step === "reading" ? "Reading receipt…" : "Finding items…"}
                                </Text>
                                <Text style={[typography.caption1, { color: T.muted, marginTop: 4 }]}>
                                    {receiptScan.step === "reading"
                                        ? "On your phone"
                                        : showModel && receiptScan.model
                                          ? receiptScan.model
                                          : "This takes a few seconds"}
                                </Text>
                            </View>
                        </Animated.View>
                    ) : null}
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}

const styles = StyleSheet.create({
    modal: { flex: 1 },

    header: {
        paddingHorizontal: 16,
        paddingTop: 16,
        paddingBottom: 8,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
    },
    closeBtn: { height: 36, width: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
    saveBtn: {
        height: 36,
        minWidth: 68,
        paddingHorizontal: 16,
        borderRadius: 18,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
    },

    body: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 48, gap: 12 },

    sectionHeader: {
        flexDirection: "row",
        alignItems: "flex-end",
        justifyContent: "space-between",
        paddingHorizontal: 16,
        marginTop: 10,
        marginBottom: -4,
    },
    sectionTitle: { ...typography.caption1, fontWeight: "600", letterSpacing: 0.4 },

    card: { borderRadius: 16, overflow: "hidden" },

    row: {
        minHeight: 48,
        paddingHorizontal: 16,
        paddingVertical: 12,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
    },
    rowBlock: { paddingHorizontal: 16, paddingVertical: 12 },
    rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    rowLabel: { ...typography.body },
    rowValue: { flexDirection: "row", alignItems: "center", gap: 6 },

    memberChip: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingVertical: 5,
        paddingLeft: 5,
        paddingRight: 12,
        borderRadius: 999,
    },
    memberAvatar: { height: 24, width: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },

    scanCard: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
    scanIcon: { height: 40, width: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },

    itemTop: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, minHeight: 52, gap: 10 },
    badge: { height: 22, minWidth: 22, paddingHorizontal: 6, borderRadius: 11, alignItems: "center", justifyContent: "center" },
    nameInput: { flex: 1, ...typography.body, paddingVertical: 14 },
    hints: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 16, paddingBottom: 12, marginTop: -4 },
    hint: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, maxWidth: "100%" },
    amountWrap: { flexDirection: "row", alignItems: "center", gap: 2 },
    amountInput: { ...typography.bodyEmphasized, minWidth: 64, textAlign: "right", paddingVertical: 14 },

    itemBottom: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 8, gap: 8 },
    categoryPill: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999 },
    sharedRow: { paddingHorizontal: 16, paddingVertical: 10 },
    // Runs to the card's edges (cancels sharedRow's padding) so a cut-off chip hints there's more to swipe.
    chipSlider: { marginHorizontal: -16 },
    expandable: { overflow: "hidden" },
    expandableInner: { position: "absolute", left: 0, right: 0, top: 0 },
    sliderFade: { position: "absolute", top: 0, bottom: 0, width: 28 },
    sliderFadeRight: { right: 0, width: 52, alignItems: "flex-end", justifyContent: "center", paddingRight: 10 },
    chipSliderContent: { flexDirection: "row", gap: 8, paddingHorizontal: 16 },
    soloHint: { flexDirection: "row", alignItems: "flex-start", gap: 6, paddingHorizontal: 16, marginTop: 8 },
    iconBtn: { height: 32, width: 32, alignItems: "center", justifyContent: "center" },

    notesInput: { ...typography.body, minHeight: 64, paddingHorizontal: 16, paddingVertical: 12, textAlignVertical: "top" },

    addItem: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 12 },

    warning: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginHorizontal: 12, marginBottom: 12, padding: 10, borderRadius: 10 },
    tipButton: { alignSelf: "flex-start", marginTop: 6 },
    tipNote: { flexDirection: "row", alignItems: "flex-start", gap: 6, paddingHorizontal: 16, paddingBottom: 10 },
    suggestTitle: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 4 },
    suggestRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
    suggestAdd: { flexDirection: "row", alignItems: "center", gap: 3, paddingVertical: 6, paddingLeft: 9, paddingRight: 12, borderRadius: 999 },

    errorCard: { padding: 14, borderWidth: StyleSheet.hairlineWidth },
    fieldError: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 10 },

    sheetBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)", justifyContent: "center", padding: 20 },
    sheet: { borderRadius: 20, overflow: "hidden", padding: 8 },
    sheetDone: { margin: 8, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
    listRow: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16, paddingVertical: 13 },

    scanOverlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: "rgba(0,0,0,0.30)",
        alignItems: "center",
        justifyContent: "center",
    },
    scanBox: { minWidth: 210, borderRadius: 22, paddingVertical: 26, paddingHorizontal: 26, alignItems: "center" },
});

/** Shared with EditCostModal. */
export { styles as costFormStyles };
