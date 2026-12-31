// src/modules/cost/AddCostModal.tsx
//
// Add cost / Review receipt form, iOS "grouped" style:
//   grey page  ->  white cards  ->  plain rows (no boxed inputs)
// Whoever holds the receipt paid for it, so Date + Paid by are set once at the top.
// Shared by lives on every item: not everyone shares everything (rice for all, eggs for two).
import React, { useMemo, useRef, useState } from "react";
import { confirmSheet } from "@/src/lib/confirmSheet";
import { KeyboardDoneBar } from "@/src/components/KeyboardDoneBar";
import { tapSuccess, tapSelection } from "@/src/lib/haptics";
import { MenuView } from "@react-native-menu/menu";
import { RollingNumber } from "../../components/RollingText";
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
    Linking,
} from "react-native";
import { Ionicons } from "@/src/components/Icon";
import { GlassView } from "../../components/Glass";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
    Easing,
    FadeIn,
    FadeInDown,
    FadeOut,
    LinearTransition,
    LayoutAnimationConfig,
    SlideInDown,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withRepeat,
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
import { MAX_SENTENCE, parseSpokenCost, type SpokenCost } from "../voice/parseSpokenCost";
import { canChooseVoiceEngine, trainVoice, useListen } from "../voice/useListen";
import { applyLearned, diffPairs, learnedWords } from "../voice/learned";
import Toast from "react-native-toast-message";
import { newClientId } from "./optimistic";
import { learnFixes, rememberedText, useVoiceStore } from "../voice/voiceStore";
import { understandSpokenCost } from "../voice/understand";
import { cleanAmount } from "../income/AddIncomeModal"; // at most 2 decimals, like the other money fields

/** Its own name, so another sheet closing never takes this one's Done button away */
const DONE_BAR = "done-bar-AddCostModal";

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
    /** The phone's tag sent with this item, kept for Try again so a save that did go through isn't added twice */
    clientId?: string;
    /** What the item was when it got its tag: changed since, it gets a new one */
    taggedAs?: string;
};

/** Everything in the sheet when Save was tapped: Try again opens the sheet with it */
export type AddCostDraft = {
    date: string;
    paidBy: string;
    shared: boolean;
    sharedAll: string[];
    perItem: boolean;
    items: ItemForm[];
    receipt: ParsedReceipt | null;
};

/** New costs the server didn't save (the list has already taken them out again) */
export type AddCostFailure = { names: string[]; draft: AddCostDraft; error: unknown };

/** Long enough for the sheet to slide away, or it would cover the banner */
const SHEET_GONE_MS = 450;

type Props = {
    open: boolean;
    onClose: () => void;
    /** What was said to Siri ("Add a cost in OzSave"): read into the card as it opens, like "Say it" */
    spoken?: string | null;
    /** Who pays as picked on Siri's card: "solo", or "paidById:sharedId,sharedId". Wins over the sentence. */
    spokenSplit?: string | null;
    /** Try again after a failed save: opens with what was entered then */
    draft?: AddCostDraft | null;
    /** The save failed after the sheet closed (it closes at once and saves behind) */
    onSaveFailed?: (failure: AddCostFailure) => void;
};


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
            text: isDark ? "#FFFFFF" : "#000000",
            muted: isDark ? "rgba(235,235,245,0.6)" : "rgba(60,60,67,0.6)",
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
    // Fades in and out rather than popping
    return (
        <Animated.View entering={FIELD_ERROR_IN} exiting={FIELD_ERROR_OUT} style={[styles.fieldError, style]}>
            <Ionicons name="alert-circle" size={13} color={T.danger} />
            <Text style={[typography.caption1, { color: T.danger, flex: 1 }]}>{message}</Text>
        </Animated.View>
    );
}

type ItemErrors = { name?: string; amount?: string; category?: string; sharedBy?: string };
type FormErrors = { paidBy?: string; sharedBy?: string; items: Record<string, ItemErrors>; count: number };

/** Gap between each part of the form appearing after a scan. Slow on purpose for now, to judge the effect. */
const REVEAL_STEP_MS = 450;
/** How each part eases in when it appears (receipt card, each scanned item, a new item). */
const EASE = Easing.inOut(Easing.ease);
const ENTER_MS = 380;
const FIELD_ERROR_IN = FadeIn.duration(220).easing(Easing.inOut(Easing.ease));
const FIELD_ERROR_OUT = FadeOut.duration(160).easing(Easing.inOut(Easing.ease));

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

/** SF Symbols for the native category menu (the pill itself keeps its Ionicons) */
const CATEGORY_SF: Record<string, string> = {
    groceries: "cart",
    rent: "house",
    utilities: "bolt",
    transport: "bus",
    private_transport: "car",
    eating_out: "fork.knife",
    shopping: "bag",
    health: "cross.case",
    entertainment: "film",
    education: "graduationcap",
    subscriptions: "repeat",
    personal_care: "sparkles",
    insurance: "checkmark.shield",
    travel: "airplane",
    other: "ellipsis.circle",
};

/**
 * Category as a compact pill. Tapping it opens Apple's own pull-down menu, which grows out of the pill
 * and shrinks back into it (no wheel that hijacks scrolling, no list floating mid-screen).
 */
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
    const current = CATEGORY_OPTIONS.find((c) => c.key === value);

    const pill = (
        <View
            accessible
            accessibilityRole="button"
            accessibilityLabel={current ? `Category, ${current.label}` : "Choose a category"}
            accessibilityState={{ disabled }}
            style={[styles.categoryPill, { backgroundColor: current ? T.chip : T.accentSoft, opacity: disabled ? 0.5 : 1 }]}
        >
            <Ionicons name={(current?.icon ?? "pricetag-outline") as any} size={14} color={current ? T.text : T.accent} />
            <Text style={[typography.footnoteEmphasized, { color: current ? T.text : T.accent }]}>
                {current?.label ?? "Category"}
            </Text>
            <Ionicons name="chevron-down" size={12} color={current ? T.muted : T.accent} />
        </View>
    );
    if (disabled) return pill;

    return (
        <MenuView
            title="Category"
            shouldOpenOnLongPress={false}
            onPressAction={({ nativeEvent }) => {
                if (nativeEvent.event !== value) tapSelection();
                onChange(nativeEvent.event);
            }}
            actions={CATEGORY_OPTIONS.map((c) => ({
                id: c.key,
                title: c.label,
                image: CATEGORY_SF[c.key],
                state: c.key === value ? ("on" as const) : ("off" as const),
            }))}
        >
            {/* A plain view: the menu itself takes the tap */}
            {pill}
        </MenuView>
    );
}

type Voice = ReturnType<typeof useListen>;

/**
 * Five calm bars that move with your voice while it listens. Each bar eases to its height instead of jumping,
 * the middle ones reach highest, and they wobble a little against each other so it reads as a voice. When you
 * pause they settle low and breathe slowly, so you can see it's still listening. Reduce Motion: no breathing,
 * and the bars just follow the level.
 */
const BAR_SHAPE = [0.55, 0.8, 1, 0.8, 0.55];
export function LevelBars({ level, T }: { level: number; T: Tokens }) {
    const reduceMotion = useReducedMotion();
    const breath = useSharedValue(0);
    React.useEffect(() => {
        if (reduceMotion) return;
        breath.value = withRepeat(withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.sin) }), -1, true);
    }, [breath, reduceMotion]);
    // A different little wobble for each bar, new with each level reading (about ten a second)
    const now = Date.now() / 1000;
    return (
        <View style={styles.levelBars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {BAR_SHAPE.map((k, i) => {
                const wobble = reduceMotion ? 1 : 0.78 + 0.22 * Math.sin(now * 9 + i * 1.7);
                return <Bar key={i} shape={k} target={Math.min(1, level * wobble)} breath={breath} T={T} />;
            })}
        </View>
    );
}
function Bar({ shape, target, breath, T }: { shape: number; target: number; breath: { value: number }; T: Tokens }) {
    const level = useSharedValue(0);
    React.useEffect(() => {
        // Up quickly, down gently: speech starts sharp and fades
        level.value = withTiming(target, { duration: target > level.value ? 110 : 260, easing: Easing.out(Easing.quad) });
    }, [target, level]);
    const style = useAnimatedStyle(() => {
        const resting = 0.06 + 0.07 * breath.value;
        return { height: 6 + 30 * shape * Math.max(resting, level.value) };
    });
    return <Animated.View style={[styles.levelBar, { backgroundColor: T.accent }, style]} />;
}

/**
 * The listening panel: your words appear as you talk, it keeps listening through pauses, and Done fills in the
 * form. Typing works too (and is all there is on phones that can't recognise speech on-device). The sentence
 * is understood on the phone: Apple Intelligence when the phone has it, the app's own rules otherwise.
 */
function VoicePanel({
    open,
    text,
    onChangeText,
    voice,
    reading,
    onReceipt,
    replacing,
    onDone,
    onCancel,
    onEditWhileListening,
    T,
}: {
    open: boolean;
    text: string;
    onChangeText: (v: string) => void;
    voice: Voice;
    /** Done was tapped: the sentence is being understood */
    reading: boolean;
    onReceipt: boolean;
    /** Saying it again redoes the cost it filled: what that is, to say so ("Milk, $8.00") */
    replacing: string | null;
    onDone: () => void;
    onCancel: () => void;
    /** Tapping the words while it listens: stop listening so they can be fixed by typing */
    onEditWhileListening: () => void;
    T: Tokens;
}) {
    const typing = !voice.available;
    const listening = voice.listening;
    const title = reading ? "Reading it…" : listening ? "Listening…" : onReceipt ? "Add one more item" : "Say or type it";
    const tip = listening
        ? "Take your time. Tap Done when you’ve finished."
        : voice.problem === "denied"
          ? "OzSave can’t use the microphone. Turn on Microphone and Speech Recognition for OzSave in Settings, or type it."
          : voice.problem === "nothing"
            ? "Didn’t catch that. Tap the mic and try again, or type it."
            : voice.problem === "failed"
              ? "Voice isn’t working right now. You can type it instead."
              : typing
                ? "Type what you bought, how much, and who shares it."
                : "Tap the mic to say it again, or fix the words by typing.";
    const canDone = !reading && (listening || !!text.trim());
    return (
        <Modal visible={open} transparent animationType="fade" onRequestClose={onCancel}>
            <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.panelWrap}>
                <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityLabel="Close" />
                <Animated.View
                    entering={SlideInDown.duration(280).easing(EASE)}
                    style={[styles.panel, { backgroundColor: T.card }]}
                    accessibilityViewIsModal
                >
                    <View style={styles.panelHead}>
                        <Text style={[typography.headline, { color: T.text }]} accessibilityRole="header" accessibilityLiveRegion="polite">
                            {title}
                        </Text>
                        <Text style={[typography.caption1, { color: T.muted }]}>Stays on your phone</Text>
                    </View>
                    {replacing && !reading ? (
                        <View style={styles.rowValue}>
                            <Ionicons name="refresh" size={13} color={T.muted} />
                            <Text style={[typography.footnote, { color: T.muted, flex: 1 }]} numberOfLines={1}>
                                This replaces {replacing}
                            </Text>
                        </View>
                    ) : null}
                    <Pressable disabled={!listening} onPress={onEditWhileListening} accessible={false}>
                        <TextInput
                            value={text}
                            onChangeText={(v) => {
                                if (voice.problem) voice.clearProblem();
                                onChangeText(v);
                            }}
                            editable={!listening && !reading}
                            pointerEvents={listening ? "none" : "auto"}
                            autoFocus={typing}
                            placeholder={listening ? "Start talking…" : "Milk $8 for Nirob and Anfal, paid by Nirob"}
                            placeholderTextColor={T.placeholder}
                            multiline
                            maxLength={MAX_SENTENCE}
                            scrollEnabled={false}
                            style={[typography.title3, styles.panelText, { color: T.text, fontWeight: "400" }]}
                            accessibilityLabel="What you said"
                        />
                    </Pressable>
                    <View style={styles.panelMiddle}>
                        {reading ? (
                            <Animated.View entering={FadeIn.duration(200)} style={styles.rowValue}>
                                <ActivityIndicator color={T.muted} />
                            </Animated.View>
                        ) : listening ? (
                            <LevelBars level={voice.level} T={T} />
                        ) : null}
                    </View>
                    {!reading ? (
                        <Text style={[typography.footnote, { color: voice.problem ? T.text : T.muted }]} accessibilityLiveRegion="polite">
                            {tip}
                            {__DEV__ && voice.problem && voice.detail ? `\n[dev] ${voice.detail}` : ""}
                        </Text>
                    ) : null}
                    {voice.problem === "denied" && !reading ? (
                        <Pressable onPress={() => Linking.openSettings()} hitSlop={8} accessibilityRole="button">
                            <Text style={[typography.footnoteEmphasized, { color: T.accent }]}>Open Settings</Text>
                        </Pressable>
                    ) : null}
                    <View style={styles.panelButtons}>
                        <Pressable
                            onPress={onCancel}
                            accessibilityRole="button"
                            style={({ pressed }) => [styles.panelButton, { backgroundColor: T.chip, opacity: pressed ? 0.7 : 1 }]}
                        >
                            <Text style={[typography.bodyEmphasized, { color: T.text }]}>Cancel</Text>
                        </Pressable>
                        {voice.available && !listening && !reading ? (
                            <Pressable
                                onPress={() => {
                                    Keyboard.dismiss();
                                    voice.start();
                                }}
                                accessibilityRole="button"
                                accessibilityLabel="Say it again"
                                style={({ pressed }) => [styles.panelMic, { backgroundColor: T.accentSoft, opacity: pressed ? 0.7 : 1 }]}
                            >
                                <Ionicons name="mic" size={22} color={T.accent} />
                            </Pressable>
                        ) : null}
                        <Pressable
                            disabled={!canDone}
                            onPress={onDone}
                            accessibilityRole="button"
                            accessibilityState={{ disabled: !canDone }}
                            style={({ pressed }) => [
                                styles.panelButton,
                                { backgroundColor: T.accent, opacity: !canDone ? 0.4 : pressed ? 0.8 : 1 },
                            ]}
                        >
                            <Text style={[typography.bodyEmphasized, { color: "#FFFFFF" }]}>Done</Text>
                        </Pressable>
                    </View>
                </Animated.View>
            </KeyboardAvoidingView>
        </Modal>
    );
}

/**
 * After a sentence fills the form: only what's left to pick. "Who's Andalib?" offers the closest housemates,
 * and an unclear category offers the likely ones. Nothing here when there's nothing to ask.
 */
function VoiceCheck({
    heard,
    showChoices,
    members,
    onPickCategory,
    onPickName,
    T,
}: {
    heard: SpokenCost;
    showChoices: boolean;
    members: Member[];
    onPickCategory: (category: string) => void;
    onPickName: (guess: number, memberId: string) => void;
    T: Tokens;
}) {
    const choices = showChoices ? heard.categoryChoices : [];
    const guesses = heard.nameGuesses ?? [];
    if (!heard.notes.length && !choices.length && !guesses.length) return null;
    const nameOf = (id: string) => firstName(members.find((m) => m._id === id)?.name) || "Someone";
    return (
        <Animated.View entering={FadeIn.duration(ENTER_MS).easing(EASE)} style={[styles.card, styles.checkCard, { backgroundColor: T.card }]}>
            {heard.notes.map((n) => (
                <View key={n} style={styles.rowValue}>
                    <Ionicons name="information-circle-outline" size={14} color={T.muted} />
                    <Text style={[typography.footnote, { color: T.muted, flex: 1 }]}>{n}</Text>
                </View>
            ))}
            {guesses.map((g, gi) => (
                <View key={`${g.heard}-${gi}`} style={{ gap: 8 }}>
                    <Text style={[typography.footnote, { color: T.muted }]}>
                        {g.role === "paidBy" ? `Who paid? I heard “${g.heard}”.` : `Who’s “${g.heard}”?`}
                    </Text>
                    <View style={styles.speakChoices}>
                        {g.options.map((id) => (
                            <Pressable
                                key={id}
                                onPress={() => onPickName(gi, id)}
                                accessibilityRole="button"
                                accessibilityLabel={g.role === "paidBy" ? `${nameOf(id)} paid` : `Add ${nameOf(id)}`}
                                style={({ pressed }) => [styles.hint, { backgroundColor: T.chip, opacity: pressed ? 0.7 : 1 }]}
                            >
                                <Ionicons name="person-outline" size={13} color={T.muted} />
                                <Text style={[typography.footnoteEmphasized, { color: T.text }]}>{nameOf(id)}</Text>
                            </Pressable>
                        ))}
                    </View>
                </View>
            ))}
            {choices.length ? (
                <View style={{ gap: 8 }}>
                    <Text style={[typography.footnote, { color: T.muted }]}>Which category is it?</Text>
                    <View style={styles.speakChoices}>
                        {choices.map((key) => {
                            const cat = CATEGORY_OPTIONS.find((c) => c.key === key);
                            if (!cat) return null;
                            return (
                                <Pressable
                                    key={key}
                                    onPress={() => onPickCategory(key)}
                                    accessibilityRole="button"
                                    style={({ pressed }) => [styles.hint, { backgroundColor: T.chip, opacity: pressed ? 0.7 : 1 }]}
                                >
                                    <Ionicons name={cat.icon as any} size={13} color={T.muted} />
                                    <Text style={[typography.footnoteEmphasized, { color: T.text }]}>{cat.label}</Text>
                                </Pressable>
                            );
                        })}
                    </View>
                </View>
            ) : null}
        </Animated.View>
    );
}

/* ---------------- main ---------------- */

export default function AddCostModal({ open, onClose, spoken: siriSpoken, spokenSplit: siriSplit, draft, onSaveFailed }: Props) {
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
    /** "Say or type it": the sentence, and what it filled in last (which item, and the category choices) */
    const [spoken, setSpoken] = useState("");
    const [heard, setHeard] = useState<{ result: SpokenCost; key: string } | null>(null);
    /** Siri's sentence, read in once the opening reset has run (and the names used before have loaded) */
    const [siriPending, setSiriPending] = useState<string | null>(null);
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
    // The sheet closes as soon as Save is tapped; the costs show in the list while they save
    const saving = false;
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
        setDate(draft?.date ?? ymdToday());
        setPaidBy(draft?.paidBy ?? currentUserId ?? "");
        setShared(draft?.shared ?? false);
        setSharedAll(draft?.sharedAll ?? everyone());
        setPerItem(draft?.perItem ?? false);
        setItems(draft?.items.length ? draft.items : [makeItem({ sharedBy: justMe() })]);
        stopReveal();
        setReceipt(draft?.receipt ?? null);
        setSpoken("");
        setHeard(null);
        setError(null);
        setShowErrors(false);
        setSiriPending(draft ? null : siriSpoken?.trim() || null);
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
        !!spoken.trim() ||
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
        confirmSheet({
            title: "Close without saving?",
            message: receipt
                ? "The scanned items will be lost and you’ll need to scan the receipt again."
                : "What you’ve entered will be lost.",
            confirmText: "Close",
            onConfirm: onClose,
        });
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
    // Also glide for a moment whenever an error line appears or goes (e.g. "Choose a category" going away
    // once one is picked), so the cards ease to their new size instead of jumping. Set while rendering,
    // because the glide has to be on in the same render as the change.
    const errorsGlideUntil = useRef(0);
    const lastErrorsSig = useRef("");
    const glideLayout = glide || Date.now() < errorsGlideUntil.current ? LinearTransition.duration(ENTER_MS).easing(EASE) : undefined;

    /** Trash button: ask first, naming the item, so a stray tap in a long receipt doesn't lose one. */
    function confirmRemoveItem(it: ItemForm, index: number) {
        const name = it.name.trim();
        const isEmpty = !name && !it.amount && !it.category && !it.notes.trim();
        if (isEmpty) {
            deleteItemSmoothly(it.key); // nothing typed in it, nothing to lose
            return;
        }
        const label = name ? `item ${index + 1} (${name})` : `item ${index + 1}`;
        confirmSheet({ title: `Delete ${label}?`, message: "You can’t undo this.", confirmText: "Delete", onConfirm: () => deleteItemSmoothly(it.key) });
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

    /* ---- say or type it ---- */
    // Voice's settings and what it has learned from your corrections (on this phone only)
    const voiceStore = useVoiceStore(currentUserId ?? null);
    const learned = voiceStore.learned;
    // Words the mic listens out for: housemates' names, the words you've corrected, then the names you use most
    const voicePeople = useMemo(
        () =>
            members
                .filter((m) => !m.left)
                .flatMap((m) => {
                    const full = (m.name ?? "").trim();
                    const first = full.split(/\s+/)[0] ?? "";
                    return first && first !== full ? [first, full] : [full];
                }),
        [members]
    );
    const voiceUsual = useMemo(
        () => [...(costNames.data ?? [])].sort((a, b) => b.count - a.count).map((c) => c.name),
        [costNames.data]
    );
    const voiceLearned = useMemo(() => learnedWords(learned), [learned]);
    const voiceWords = useMemo(() => [...voicePeople, ...voiceLearned, ...voiceUsual], [voicePeople, voiceLearned, voiceUsual]);
    // The trained engine's vocabulary, built on the phone while the form is open (only rebuilt when words change)
    React.useEffect(() => {
        if (!open || !canChooseVoiceEngine || voiceStore.engine !== "trained") return;
        const t = setTimeout(() => {
            trainVoice(voicePeople, voiceUsual.slice(0, 60), voiceLearned).then((how) => {
                if (__DEV__) console.log("[voice] trained vocabulary:", how);
            });
        }, 400);
        return () => clearTimeout(t);
    }, [open, voiceStore.engine, voicePeople, voiceUsual, voiceLearned]);
    /** The words as heard when listening ended, to learn from what's changed before Done */
    const heardText = useRef("");
    /** The listening panel is up */
    const [voiceOpen, setVoiceOpen] = useState(false);
    /** Done was tapped: the sentence is being understood */
    const [reading, setReading] = useState(false);
    /** Fill the form when listening ends (Done), or just leave the words to fix (tapped the words) */
    const fillOnEnd = useRef(false);
    const voice = useListen({
        words: voiceWords,
        choice: voiceStore.engine,
        // Words it's been corrected on before are put right as you talk
        onHeard: (text) => setSpoken(applyLearned(text, learned).slice(0, MAX_SENTENCE)),
        onDone: (text) => {
            const said = applyLearned(text, learned).slice(0, MAX_SENTENCE);
            heardText.current = said;
            if (said) setSpoken(said);
            const fill = fillOnEnd.current;
            fillOnEnd.current = false;
            if (fill && said) fillFromSpeech(said);
        },
    });
    // Closing the form or starting a scan stops listening
    React.useEffect(() => {
        if (!open || busy) {
            voice.cancel();
            setVoiceOpen(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, busy]);

    function openVoice() {
        Keyboard.dismiss();
        setSpoken("");
        heardText.current = "";
        voice.clearProblem();
        setVoiceOpen(true);
        if (voice.available) voice.start();
    }
    function voiceDone() {
        if (voice.listening) {
            fillOnEnd.current = true;
            voice.stop();
        } else fillFromSpeech(spoken);
    }
    function voiceCancel() {
        fillOnEnd.current = false;
        voice.cancel();
        setReading(false);
        setVoiceOpen(false);
    }

    /** `firstNote`: shown first under the card (e.g. what Siri heard) */
    async function fillFromSpeech(submitted: string, firstNote?: string) {
        const text = submitted.trim();
        if (!text || reading) return;
        // Words fixed by typing after listening: learn them for next time
        const remembered =
            heardText.current && heardText.current.trim() !== text
                ? rememberedText(learnFixes(diffPairs(heardText.current, text)))
                : null;
        heardText.current = "";
        Keyboard.dismiss();
        setReading(true);
        let result: SpokenCost;
        try {
            result = await understandSpokenCost(text, {
                today: new Date(),
                meId: currentUserId ?? null,
                members: members.filter((m) => !m.left).map((m) => ({ id: m._id, name: m.name })),
                history: costNames.data ?? [],
            });
        } catch {
            result = parseSpokenCost(text, {
                today: new Date(),
                meId: currentUserId ?? null,
                members: members.filter((m) => !m.left).map((m) => ({ id: m._id, name: m.name })),
                history: costNames.data ?? [],
            });
        }
        if (remembered) result.notes.push(remembered);
        if (firstNote) result.notes.unshift(firstNote);
        setReading(false);
        setVoiceOpen(false);
        const patch = {
            name: result.name ?? "",
            amount: result.amount !== null ? result.amount.toFixed(2) : "",
            category: result.category ?? "",
            ...(receipt ? { notes: receipt.store ? `${receipt.store} receipt` : "" } : {}),
        };
        // Saying it again is a redo: the item it filled starts over from the new sentence (nothing from the
        // first one, or from changes made to it since, is kept). Otherwise the first empty item, or a new one.
        const redo = items.find((it) => it.key === heard?.key);
        const target = redo ?? items.find((it) => !it.name.trim() && !it.amount && !it.category && !it.notes.trim());
        let key: string;
        if (target) {
            key = target.key;
            const fresh = makeItem({ key, ...patch });
            setItems((prev) => prev.map((it) => (it.key === key ? (redo ? fresh : { ...it, ...patch }) : it)));
        } else {
            const item = makeItem(patch);
            key = item.key;
            setItems((prev) => [...prev, item]);
        }
        // On a scanned receipt it's only one more item: the receipt keeps its own day and split
        if (receipt) {
            if (result.date || result.split || result.paidBy) {
                result.notes.push("Added to the receipt, which keeps its own date and who pays.");
            }
            setHeard({ result, key });
            return;
        }
        // A redo starts the day and who pays over too: what the new sentence says, or back to today and just you
        if (result.date) setDate(result.date);
        else if (redo) setDate(ymdToday());
        if (result.split && canShare) {
            setShared(true);
            setPaidBy(result.paidBy ?? currentUserId ?? "");
            setSharedAll(result.split);
            setPerItem(false);
        } else if (redo) setSharing(false);
        setHeard({ result, key });
    }
    // From Siri: fill the card the way "Say it" does, and say what was heard
    React.useEffect(() => {
        if (!open || !siriPending || costNames.isLoading) return;
        const said = siriPending.slice(0, MAX_SENTENCE);
        setSiriPending(null);
        setSpoken(said);
        // Who pays was picked on Siri's card: keep that over what the sentence says (applied once it's read)
        fillFromSpeech(said, `Siri heard “${said}”. Check it before you save.`).finally(() => {
            if (!siriSplit || !canShare) return;
            if (siriSplit === "solo") return setSharing(false);
            const [payer, list] = siriSplit.split(":");
            const known = new Set(members.map((m) => m._id));
            const sharers = (list ?? "").split(",").filter((id) => known.has(id));
            if (!known.has(payer) || !sharers.length) return;
            setShared(true);
            setPaidBy(payer);
            setSharedAll(sharers);
            setPerItem(false);
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, siriPending, costNames.isLoading]);
    function pickSpokenCategory(category: string) {
        if (!heard) return;
        updateItem(heard.key, { category });
    }
    /** "Who's Andalib?" -> Anfal: add them to the split, or make them the payer */
    function pickSpokenName(guess: number, memberId: string) {
        if (!heard) return;
        const g = heard.result.nameGuesses[guess];
        if (!g) return;
        // "Bria" was Priya: next time it's heard, it's put right
        const picked = firstName(members.find((m) => m._id === memberId)?.name);
        const remembered = picked ? rememberedText(learnFixes([{ heard: g.heard, meant: picked }])) : null;
        if (!receipt && canShare) {
            const me = currentUserId ?? "";
            if (g.role === "paidBy") {
                if (!shared) setSharedAll(heard.result.split ?? everyone());
                setShared(true);
                setPerItem(false);
                setPaidBy(memberId);
            } else {
                const base = shared ? sharedAll : (heard.result.split ?? [me]);
                if (!shared) setPaidBy(heard.result.paidBy ?? me);
                setShared(true);
                setPerItem(false);
                setSharedAll([...new Set([...base, memberId])].filter(Boolean));
            }
        }
        setHeard({
            ...heard,
            result: {
                ...heard.result,
                nameGuesses: heard.result.nameGuesses.filter((_, i) => i !== guess),
                notes: remembered ? [...heard.result.notes, remembered] : heard.result.notes,
            },
        });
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
        // What was said before is now part of what the receipt replaced
        setSpoken("");
        setHeard(null);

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
    /**
     * A new scan replaces every item. Ask first when that would lose something entered: a cost typed or
     * said before scanning, or an item said after it. "Add the rest" joins the photos, so it never asks.
     */
    function openScanMenu(addRest = false) {
        if (addRest) return showScanMenu(true);
        const entered = items.some((it) => !!it.name.trim() || !!it.amount || !!it.category || !!it.notes.trim());
        const voiceOnReceipt = !!receipt && !!heard && items.some((it) => it.key === heard.key);
        if (receipt ? !voiceOnReceipt : !entered) return showScanMenu(false);
        const keepsSplit = !receipt && shared ? " Split with housemates stays as you set it." : "";
        Alert.alert(
            receipt ? "Scan again?" : "Replace what you’ve entered?",
            receipt
                ? "The new scan replaces every item, including the one you added."
                : `The receipt’s items will take the place of the cost you’ve entered.${keepsSplit}`,
            [
                { text: "Cancel", style: "cancel" },
                { text: receipt ? "Scan again" : "Replace", style: "destructive", onPress: () => showScanMenu(false) },
            ]
        );
    }

    async function showScanMenu(addRest: boolean) {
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
            else if (Number(it.amount) > 1_000_000) e.amount = "Amount can be up to $1,000,000.";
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
    const errorsSig = JSON.stringify(shown);
    if (errorsSig !== lastErrorsSig.current) {
        if (lastErrorsSig.current) errorsGlideUntil.current = Date.now() + ENTER_MS + 300;
        lastErrorsSig.current = errorsSig;
    }

    /** Bring the first problem into view (matters on long receipts). */
    function scrollToFirstError(e: FormErrors) {
        const key = e.paidBy || e.sharedBy ? "split" : items.find((it) => e.items[it.key])?.key;
        const y = key ? fieldY.current[key] : undefined;
        if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, y - 40), animated: true });
    }

    /* ---- save ---- */
    /**
     * Each item with the phone's tag for it. A Try again keeps an item's tag when nothing about it changed,
     * so if the first save did reach the server, it isn't saved twice; a changed item is a new cost.
     */
    function taggedItems(): ItemForm[] {
        return items.map((it) => {
            const as = JSON.stringify([it.name.trim(), it.amount, it.category, it.notes.trim(), date, solo, paidBy, perItem ? it.sharedBy : sharedAll]);
            return it.clientId && it.taggedAs === as ? it : { ...it, clientId: newClientId(), taggedAs: as };
        });
    }

    function buildPayload(list: ItemForm[]) {
        const costs = list.map((it) => ({
            name: it.name.trim(),
            amount: Number(it.amount),
            category: it.category,
            ...(solo ? {} : { paidBy, sharedBy: perItem ? it.sharedBy : sharedAll }),
            date: new Date(date).toISOString(),
            notes: it.notes.trim() || undefined,
            clientId: it.clientId,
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
        if (items.length > 50) {
            setError({ title: "Too many at once", message: `You can add up to 50 costs at once. Remove ${items.length - 50} and add them after.` });
            return;
        }
        // The said item's name, fixed before saving ("Kohls" -> "Coles"): learn it for next time
        const said = heard ? items.find((it) => it.key === heard.key) : null;
        let remembered: string | null = null;
        if (said && heard?.result.name && said.name.trim() && said.name.trim() !== heard.result.name) {
            remembered = rememberedText(learnFixes(diffPairs(heard.result.name, said.name.trim())));
        }
        // Closes now: the new costs show in the list straight away and save behind it
        const list = taggedItems();
        const kept: AddCostDraft = { date, paidBy, shared, sharedAll, perItem, items: list, receipt };
        const names = list.map((it) => it.name.trim());
        const closedAt = Date.now();
        add.mutateAsync(buildPayload(list) as any).catch((error) => {
            // Once the sheet has slid away, or it would cover the banner
            const wait = Math.max(0, SHEET_GONE_MS - (Date.now() - closedAt));
            setTimeout(() => onSaveFailed?.({ names, draft: kept, error }), wait);
        });
        tapSuccess();
        onClose();
        // Once the form has slid away, or it would cover the message
        if (remembered) {
            const text1 = remembered;
            setTimeout(() => Toast.show({ type: "success", text1, position: "top" }), SHEET_GONE_MS);
        }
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
                        <Pressable onPress={requestClose} disabled={busy} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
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
                            <>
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
                            {/* Missed an item: say or type it, and it's added to this receipt */}
                            <Pressable
                                disabled={busy}
                                onPress={openVoice}
                                accessibilityRole="button"
                                accessibilityLabel="Missed something? Say or type one more item"
                                style={({ pressed }) => [
                                    styles.card,
                                    styles.missedRow,
                                    { backgroundColor: T.card, opacity: busy ? 0.5 : pressed ? 0.8 : 1 },
                                ]}
                            >
                                <Ionicons name="mic" size={18} color={T.accent} />
                                <Text style={[typography.subheadline, { color: T.text, flex: 1 }]}>Missed something? Say or type it</Text>
                                <Ionicons name="chevron-forward" size={16} color={T.placeholder} />
                            </Pressable>
                            {heard ? (
                                <VoiceCheck
                                    heard={heard.result}
                                    showChoices={!items.find((it) => it.key === heard.key)?.category}
                                    members={members}
                                    onPickCategory={pickSpokenCategory}
                                    onPickName={pickSpokenName}
                                    T={T}
                                />
                            ) : null}
                            </>
                        ) : (
                            <>
                            {/* Scan, with the mic beside it */}
                            <View style={styles.fillRow}>
                                <Pressable
                                    disabled={busy}
                                    onPress={() => openScanMenu()}
                                    accessibilityState={{ disabled: busy }}
                                    style={({ pressed }) => [
                                        styles.card,
                                        styles.scanCard,
                                        { flex: 1, backgroundColor: T.card, opacity: pressed ? 0.8 : 1 },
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
                                <Pressable
                                    disabled={busy}
                                    onPress={openVoice}
                                    accessibilityRole="button"
                                    accessibilityLabel="Say or type a cost"
                                    accessibilityHint="Say what you bought, how much and who shares it, then tap Done"
                                    style={({ pressed }) => [
                                        styles.card,
                                        styles.micTile,
                                        { backgroundColor: T.card, opacity: busy ? 0.5 : pressed ? 0.8 : 1 },
                                    ]}
                                >
                                    <View style={[styles.scanIcon, { backgroundColor: T.accent }]}>
                                        <Ionicons name="mic" size={20} color="#FFFFFF" />
                                    </View>
                                    <Text style={[typography.caption1, { color: T.muted }]}>Say it</Text>
                                </Pressable>
                            </View>
                            {heard ? (
                                <VoiceCheck
                                    heard={heard.result}
                                    showChoices={!items.find((it) => it.key === heard.key)?.category}
                                    members={members}
                                    onPickCategory={pickSpokenCategory}
                                    onPickName={pickSpokenName}
                                    T={T}
                                />
                            ) : null}
                            </>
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
                            right={<RollingNumber value={total} text={money(total)} height={18} style={[typography.footnoteEmphasized, { color: T.text }]} />}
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
                                            onChangeText={(v) => updateItem(it.key, { amount: cleanAmount(v) })}
                                            placeholder="0.00"
                                            placeholderTextColor={itErr.amount ? T.danger : T.placeholder}
                                            keyboardType="decimal-pad"
                                            inputAccessoryViewID={DONE_BAR}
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
                                        <Pressable disabled={busy} onPress={() => confirmRemoveItem(it, index)} hitSlop={8} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel="Delete item">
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
                                            maxLength={500}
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
            <VoicePanel
                open={voiceOpen}
                text={spoken}
                onChangeText={setSpoken}
                voice={voice}
                reading={reading}
                onReceipt={!!receipt}
                replacing={(() => {
                    const it = heard ? items.find((x) => x.key === heard.key) : null;
                    if (!it || (!it.name.trim() && !it.amount)) return null;
                    const amt = Number(it.amount);
                    return [it.name.trim(), it.amount && Number.isFinite(amt) ? money(amt) : ""].filter(Boolean).join(", ");
                })()}
                onDone={voiceDone}
                onCancel={voiceCancel}
                onEditWhileListening={() => {
                    fillOnEnd.current = false;
                    voice.stop();
                }}
                T={T}
            />
            <KeyboardDoneBar id={DONE_BAR} />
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
    fillRow: { flexDirection: "row", gap: 10 },
    micTile: { width: 86, alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 12 },
    missedRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 14 },
    checkCard: { gap: 12, padding: 14 },
    panelWrap: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.4)" },
    panel: { borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 36, gap: 12 },
    panelHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
    panelText: { minHeight: 84, paddingTop: 4, paddingBottom: 4 },
    panelMiddle: { height: 40, alignItems: "center", justifyContent: "center" },
    levelBars: { flexDirection: "row", alignItems: "center", gap: 6, height: 40 },
    levelBar: { width: 6, borderRadius: 3 },
    panelButtons: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 4 },
    panelButton: { flex: 1, height: 50, borderRadius: 14, alignItems: "center", justifyContent: "center" },
    panelMic: { width: 50, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center" },
    speakChoices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },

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
