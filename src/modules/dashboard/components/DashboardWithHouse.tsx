import React, { useCallback, useMemo, useState, useEffect, useRef } from "react";
import Toast from "react-native-toast-message";
import { useQueryClient } from "@tanstack/react-query";
import {
  Animated,
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  Platform,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from "react-native";
import { useTheme } from "../../../context/ThemeContext";
import { useScrollToTop } from "../../../hooks/useScrollToTop";
import { useRemountOnThemeRefocus } from "../../../hooks/useRemountOnThemeRefocus";
import { DashboardHeader } from "./period/DashboardHeader";
import { headerHeightEstimate, useSafeTop, useHeaderFold } from "../../../components/LargeTitleHeader";
import { StatusPill } from "../../../components/StatusPill";
import type { RangeKey } from "./period/DashboardHeader";
import { DashboardBarChart } from "./period/DashboardBarChart";
import type { BarPoint } from "./period/DashboardBarChart";
import {
  CategoryInsights,
  CategoryPieItem,
  CategorySectionCard,
} from "./period/CategorySectionCard";
import { IncomeBreakdownCard } from "./period/IncomeBreakdownCard";
import { PeriodSummaryCards } from "./period/PeriodSummaryCards";
import DashboardBalancesCard from "./period/DashboardBalancesCard";
import { JoinHouseCard, useJoinCardHidden } from "./period/JoinHouseCard";
import { NeedsAttentionCard, useAttentionItems } from "./period/NeedsAttentionCard";
import { Ionicons } from "@/src/components/Icon";
import Reanimated from "react-native-reanimated";
import { sectionIn, sectionOut, smoothLayout } from "./period/motion";
import { WidgetStack } from "./period/WidgetStack";
import { SmartAlertsCard } from "./period/SmartAlertsCard";
import { InsightsGridCard } from "./period/InsightsGridCard";
import { IncomeInsightsCard } from "./period/IncomeInsightsCard";
import DashboardAiSummaryButton from "./period/DashboardAiSummaryButton";
import DashboardAiSummaryModal from "./period/DashboardAiSummaryModal";
import { BillingSavingsPlannerCard } from "./period/BillingSavingsPlannerCard";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GoalsCard } from "../../goals/GoalsCard";
import { SpendingPatternCard } from "../../spending/SpendingPatternCard";
import { typography } from "../../../theme/typography";
import { periodBounds } from "../period";

type HouseBase = { _id: string; name: string };
type PeriodDashboard = any;
type DashboardBalances = any;

type Props = {
  house: HouseBase | null;
  period: PeriodDashboard | null;
  balances: DashboardBalances | null;
  error: string | null;

  range: RangeKey;
  anchor: string;
  canGoForward: boolean;

  isFetching?: boolean;
  /** The numbers on screen are still the last period's while the tapped one loads. */
  isSwitching?: boolean;
  onRefresh: () => Promise<any> | void;
  onPrev: () => void;
  onNext: () => void;
  onRangeChange: (r: RangeKey) => void;
};

function rangeMetaOf(range: RangeKey) {
  const label =
    range === "7d"
      ? "Last 7 days"
      : range === "14d"
        ? "Last 14 days"
        : range === "30d"
          ? "Last 30 days"
          : "Last 90 days";

  return { label };
}

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

function shortLabel(ymd: string) {
  if (!ymd || typeof ymd !== "string") return "";
  const mm = ymd.slice(5, 7);
  const dd = ymd.slice(8, 10);
  return mm && dd ? `${mm}/${dd}` : ymd;
}

const MONTHS_LONG = ["January","February","March","April","May","June","July","August","September","October","November","December"];

function ymdParts(ymd: string) {
  const [y, m, d] = ymd.split("-").map(Number);
  return { y, m, d };
}

/** "7 – 13 Dec", "28 Dec – 3 Jan", "28 Dec 2025 – 3 Jan 2026"; a month view reads "December 2026". */
function periodDateLabel(start: string, end: string, range: RangeKey) {
  const s = ymdParts(start);
  const e = ymdParts(end);
  if (range === "30d") return `${MONTHS_LONG[s.m - 1]} ${s.y}`;
  const thisYear = new Date().getFullYear();
  if (s.y !== e.y) return `${s.d} ${MONTHS[s.m - 1]} ${s.y} – ${e.d} ${MONTHS[e.m - 1]} ${e.y}`;
  const year = s.y !== thisYear ? ` ${s.y}` : "";
  if (s.m !== e.m) return `${s.d} ${MONTHS[s.m - 1]} – ${e.d} ${MONTHS[e.m - 1]}${year}`;
  return `${s.d} – ${e.d} ${MONTHS[s.m - 1]}${year}`;
}

/** The period before the shown one, by name, for "Compared with …": "November", "last week", "16 – 29 Nov". */
function previousPeriodLabel(start: string | undefined, range: RangeKey, relative: string) {
  if (!start) return "the period before";
  const s = ymdParts(start);
  if (range === "30d") {
    const m = s.m === 1 ? 12 : s.m - 1;
    const y = s.m === 1 ? s.y - 1 : s.y;
    return `${MONTHS_LONG[m - 1]}${y !== new Date().getFullYear() ? ` ${y}` : ""}`;
  }
  if (range === "7d" && relative === "This week") return "last week";
  const days = range === "7d" ? 7 : 14;
  const ymd = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const prevEnd = new Date(s.y, s.m - 1, s.d - 1);
  const prevStart = new Date(s.y, s.m - 1, s.d - days);
  return periodDateLabel(ymd(prevStart), ymd(prevEnd), range);
}

/** Where the shown period sits from today: "This week", "Last week", "3 weeks ago", "Last month"… */
function periodRelativeLabel(range: RangeKey, anchor: string, periodStart?: string) {
  const now = new Date();
  if (range === "30d") {
    const s = periodStart ? ymdParts(periodStart) : ymdParts(anchor);
    const n = (now.getFullYear() - s.y) * 12 + (now.getMonth() + 1 - s.m);
    if (n <= 0) return "This month";
    if (n === 1) return "Last month";
    return `${n} months ago`;
  }
  const a = ymdParts(anchor);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((today.getTime() - new Date(a.y, a.m - 1, a.d).getTime()) / 86400000);
  const step = range === "7d" ? 7 : 14;
  const n = Math.max(0, Math.round(days / step));
  if (range === "7d") {
    if (n === 0) return "This week";
    if (n === 1) return "Last week";
    return `${n} weeks ago`;
  }
  if (n === 0) return "These 2 weeks";
  if (n === 1) return "The 2 weeks before";
  return `${n * 2} weeks ago`;
}

function AnimatedCard({
  children,
  delay = 0,
  revision,
}: {
  children: React.ReactNode;
  delay?: number;
  revision: number;
}) {
  // Only animates `transform`, never `opacity` — animating opacity on an
  // ancestor of a GlassView permanently breaks its native glass rendering
  // on iOS 26.1+ (see AnimatedListItem in cost/income/billing screens).
  const scale = useRef(new Animated.Value(0.94)).current;

  function animate() {
    scale.setValue(0.94);
    const t = setTimeout(() => {
      Animated.spring(scale, {
        toValue: 1,
        useNativeDriver: true,
        damping: 14,
        mass: 0.7,
        stiffness: 180,
      }).start();
    }, delay);
    return t;
  }

  // Mount — wave in on first render
  useEffect(() => {
    const t = animate();
    return () => clearTimeout(t);
  }, []);

  // Data refresh — re-wave when new data arrives
  // Disabled: re-triggering this scale animation on every period/range
  // change made the dashboard visibly "jump" each time you navigated.
  // useEffect(() => {
  //   if (revision === 0) return;
  //   const t = animate();
  //   return () => clearTimeout(t);
  // }, [revision]);

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      {children}
    </Animated.View>
  );
}

/** One part of the dashboard (heading + card). Eases to its new place and size instead of jumping. */
function Section({ children, onLayout }: { children: React.ReactNode; onLayout?: (e: LayoutChangeEvent) => void }) {
  return (
    <Reanimated.View layout={smoothLayout} onLayout={onLayout} collapsable={false} style={{ gap: 10 }}>
      {children}
    </Reanimated.View>
  );
}

export default function DashboardWithHouse({
  house,
  period,
  balances,
  error,
  range,
  anchor,
  canGoForward,
  isFetching,
  isSwitching,
  onRefresh,
  onPrev,
  onNext,
  onRangeChange,
}: Props) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const joinCard = useJoinCardHidden();

  const scrollRef = useScrollToTop<ScrollView>("/dashboard");
  const remountKey = useRemountOnThemeRefocus();
  const shownErrorRef = useRef<string | null>(null);

  const [revision, setRevision] = useState(0);
  const prevPeriodRef = useRef<any>(null);
  useEffect(() => {
    if (period && period !== prevPeriodRef.current) {
      prevPeriodRef.current = period;
      setRevision((r) => r + 1);
      // The new dates are in: keep the same card pinned while the cards ease to their new sizes
      anchorFrozenUntil.current = Date.now() + 900;
    }
  }, [period]);

  useEffect(() => {
    if (!error) {
      shownErrorRef.current = null;
      return;
    }

    if (shownErrorRef.current === error) return;

    shownErrorRef.current = error;

    Toast.show({
      type: "error",
      text1: "Couldn't load your dashboard",
      text2: error,
      position: "top",
      visibilityTime: 5000, // goes away by itself; tap or swipe up to close sooner
      onPress: () => Toast.hide(),
    });
  }, [error]);

  const insets = useSafeAreaInsets();
  const TOPBAR_H = 52;
  const bottomSpace = TOPBAR_H + insets.bottom + 16;

  const T = useMemo(() => {
    const bg = isDark ? "#000000" : "#F2F2F7";
    const text = isDark ? "#FFFFFF" : "#000000";
    const muted = isDark ? "rgba(235,235,245,0.6)" : "rgba(60,60,67,0.6)";
    return { bg, text, muted };
  }, [isDark]);

  const spinnerColor = isDark ? "#FFFFFF" : "rgba(15,23,42,0.85)";

  const rangeMeta = useMemo(() => rangeMetaOf(range), [range]);

  // Worked out from the tapped period, so the header changes the moment you tap
  const bounds = useMemo(() => periodBounds(range, anchor), [range, anchor]);
  const dateLabel = useMemo(() => periodDateLabel(bounds.start, bounds.end, range), [bounds, range]);

  const relativeLabel = useMemo(
    () => periodRelativeLabel(range, anchor, bounds.start),
    [range, anchor, bounds.start]
  );

  const previousLabel = useMemo(
    () => previousPeriodLabel(bounds.start, range, relativeLabel),
    [bounds.start, range, relativeLabel]
  );

  const [pullRefreshing, setPullRefreshing] = useState(false);
  const queryClient = useQueryClient();

  async function handlePullRefresh() {
    setPullRefreshing(true);
    try {
      // Not in a house: also re-check a join request, so an approval shows up straight away
      await Promise.all([
        onRefresh(),
        queryClient.refetchQueries({ queryKey: ["goals"] }),
        queryClient.refetchQueries({ queryKey: ["spendingPattern"] }),
        !house ? queryClient.refetchQueries({ queryKey: ["myJoinRequest"] }) : null,
      ]);
    } finally {
      setPullRefreshing(false);
    }
  }

  // Switching period: the cards never dim or flash. The numbers roll and the cards ease to their new
  // size when the new dates are in; if that takes a moment, a small pill says what's loading. Wait a
  // beat first so a quick or preloaded period doesn't flash the pill either.
  const [showSwitching, setShowSwitching] = useState(false);
  useEffect(() => {
    if (!isSwitching) {
      setShowSwitching(false);
      return;
    }
    const t = setTimeout(() => setShowSwitching(true), 250);
    return () => clearTimeout(t);
  }, [isSwitching]);
  const loadingText = `Loading ${relativeLabel.charAt(0).toLowerCase()}${relativeLabel.slice(1)}…`;

  const [viewportH, setViewportH] = useState(0);
  // Starts at the header's real size (title row + the Week / 2 weeks / Month switch), so the page
  // doesn't shift when it's first measured
  const safeTop = useSafeTop();
  const [headerHeight, setHeaderHeight] = useState(() => headerHeightEstimate(safeTop, 10 + 32));
  const topInset = headerHeight + 8;

  // The Week / 2 weeks / Month row folds up while you scroll down, and comes back when you scroll up or reach the top
  const { compact, onScroll: onDashboardScroll, resync: resyncHeaderFold } = useHeaderFold();
  const [summaryOpen, setSummaryOpen] = useState(false);
  const onLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (h && h !== viewportH) setViewportH(h);
  };

  // Changing the dates while scrolled down: the scroll view keeps the card you're looking at in place
  // (maintainVisibleContentPosition below), but if the page gets shorter than where you are, iOS has to
  // pull everything up. So the page keeps its length until you scroll back up to where it really ends;
  // the extra room is empty space past the last card, only seen by scrolling past the end.
  const scrollY = useRef(0);
  const contentH = useRef(0);
  const naturalEndY = useRef(0); // where the cards end (the filler's top), without the held length
  const [holdH, setHoldH] = useState(0);
  // Which card iOS keeps in place: the first one whose top shows below the header (the card you're
  // looking at). Left to itself it picks the first card even partly on screen, which can be the bottom
  // edge of a card peeking out behind the header, and that's often the very card that shrinks.
  const sectionTops = useRef<Record<string, number>>({});
  const sectionOrder = useRef<string[]>([]);
  const markTop = useCallback(
    (key: string) => (e: LayoutChangeEvent) => {
      sectionTops.current[key] = e.nativeEvent.layout.y;
    },
    []
  );
  const [anchorIdx, setAnchorIdx] = useState(0);
  const anchorFrozenUntil = useRef(0); // while the dates change, the pinned card stays the same one
  const topInsetRef = useRef(0);
  topInsetRef.current = topInset;
  const updateAnchor = useCallback((y: number) => {
    const order = sectionOrder.current;
    let idx = 0;
    if (y > 24) {
      const line = y + topInsetRef.current - 1;
      idx = order.length - 1;
      for (let i = 0; i < order.length; i++) {
        const top = sectionTops.current[order[i]];
        if (top !== undefined && top >= line) {
          idx = i;
          break;
        }
      }
    }
    setAnchorIdx((cur) => (cur === idx ? cur : idx));
  }, []);
  const holdLength = useCallback(() => {
    updateAnchor(scrollY.current);
    // Until the new dates are in (see the period effect above); capped in case they never come
    anchorFrozenUntil.current = Date.now() + 4000;
    if (scrollY.current > 24 && contentH.current > 0) setHoldH(contentH.current);
  }, [updateAnchor]);
  const onPrevKeep = useCallback(() => {
    holdLength();
    onPrev();
  }, [holdLength, onPrev]);
  const onNextKeep = useCallback(() => {
    holdLength();
    onNext();
  }, [holdLength, onNext]);
  const onRangeChangeKeep = useCallback(
    (r: Parameters<typeof onRangeChange>[0]) => {
      holdLength();
      onRangeChange(r);
    },
    [holdLength, onRangeChange]
  );
  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = e.nativeEvent.contentOffset.y;
      scrollY.current = y;
      // While the dates change, the page moves by itself to keep your card in place: that isn't you
      // scrolling, so the header neither folds nor unfolds
      if (Date.now() > anchorFrozenUntil.current) {
        onDashboardScroll(e);
        updateAnchor(y);
      } else {
        resyncHeaderFold(y);
      }
      // Back where the cards really end: let the page take its own length again, with nothing moving
      if (holdH && y + viewportH <= naturalEndY.current + bottomSpace + 1) setHoldH(0);
    },
    [onDashboardScroll, resyncHeaderFold, holdH, viewportH, bottomSpace, updateAnchor]
  );

  const barData: BarPoint[] = useMemo(() => {
    const labels: string[] = period?.labels ?? [];
    if (!labels.length) return [];

    const cost: any[] = period?.series?.cost ?? [];
    const manual: any[] = period?.series?.income?.manual ?? [];
    const estimate: any[] = period?.series?.income?.estimate ?? [];

    return labels.map((dayKey: string, i: number) => ({
      dayKey,
      dayLabel: shortLabel(dayKey),
      cost: Number(cost[i] ?? 0),
      manual: Number(manual[i] ?? 0),
      estimate: Number(estimate[i] ?? 0),
    }));
  }, [period]);

  const categoryPie: CategoryPieItem[] = useMemo(() => {
    const raw = period?.breakdown?.costByCategory ?? [];
    if (!Array.isArray(raw)) return [];

    return raw
      .filter((x: any) => x && x.category != null)
      .map((x: any) => ({
        category: String(x.category),
        amount: Number(x.amount ?? 0),
        percent: Number(x.percent ?? 0),
      }));
  }, [period]);

  const categoryInsights: CategoryInsights | undefined = useMemo(() => {
    const ci = period?.categoryInsights;
    if (!ci || typeof ci !== "object") return undefined;
    return ci;
  }, [period]);

  const summary = useMemo(() => {
    return {
      totalCost: Number(period?.summary?.cost ?? 0),
      manualIncome: Number(period?.summary?.income?.manual ?? 0),
      toCome: Number(period?.summary?.income?.toCome ?? 0),
      notConfirmed: Number(period?.summary?.income?.notConfirmed ?? 0),
      perDay: Number(period?.incomePerDay ?? 0),
      toConfirmCount: Number(period?.incomeToConfirm?.count ?? 0),
    };
  }, [period]);

  // "Needs your attention" is about now, so it only shows on the current week / 2 weeks / month
  const isCurrent = relativeLabel === "This week" || relativeLabel === "These 2 weeks" || relativeLabel === "This month";
  // "Spent this week", "Spent last week", "Spent that week", "Spent in those 2 weeks", "Spent in October"
  const periodWord =
    isCurrent || relativeLabel === "Last week" || relativeLabel === "Last month"
      ? relativeLabel.charAt(0).toLowerCase() + relativeLabel.slice(1)
      : range === "7d"
        ? "that week"
        : range === "14d"
          ? "in those 2 weeks"
          : `in ${MONTHS_LONG[ymdParts(bounds.start).m - 1]}${ymdParts(bounds.start).y !== new Date().getFullYear() ? ` ${ymdParts(bounds.start).y}` : ""}`;
  // The summary card's "vs" lines: "$16 more than last week", "Nothing in November"
  const compareWith =
    range === "7d" ? (isCurrent ? "last week" : "the week before")
    : range === "14d" ? "the 2 weeks before"
    : `in ${previousLabel}`;
  // The bills card shows the month the dates fall in (weeks: this month; months: that month)
  const billsHeading = useMemo(() => {
    const m = String(period?.billingSavingsPlanner?.month ?? "");
    const [y, mm] = m.split("-").map(Number);
    const now = new Date();
    if (!y || !mm || (y === now.getFullYear() && mm === now.getMonth() + 1)) return "Bills this month";
    return `Bills in ${MONTHS_LONG[mm - 1]}${y !== now.getFullYear() ? ` ${y}` : ""}`;
  }, [period?.billingSavingsPlanner?.month]);
  const balancesY = useRef(0);
  const openBalances = useCallback(() => {
    scrollRef.current?.scrollTo({ y: Math.max(0, balancesY.current - 4), animated: true });
  }, [scrollRef]);
  const attentionAll = useAttentionItems({
    inHouse: !!house,
    paydaysToCheck: summary.toConfirmCount,
    planner: period?.billingSavingsPlanner,
    onOpenBalances: openBalances,
  });
  const attention = isCurrent ? attentionAll : [];

  // The scroll view's direct children, top to bottom (for the pinned card, above)
  sectionOrder.current = [
    ...(!house && joinCard.hidden === false ? ["join"] : []),
    "summary",
    ...(attention.length > 0 ? ["attention"] : []),
    "money",
    "goals",
    "pattern",
    "bills",
    ...(house ? ["balances"] : []),
  ];

  const hasMoneyInOut =
    barData.some((d) => d.cost > 0 || d.manual > 0 || d.estimate > 0) ||
    categoryPie.some((c) => c.amount > 0) ||
    (period?.incomeByPay ?? []).length > 0;

  return (
    <View key={remountKey} style={[styles.screen, { backgroundColor: T.bg }]} onLayout={onLayout}>
      <DashboardHeader
        range={range}
        onRangeChange={onRangeChangeKeep}
        dateLabel={dateLabel}
        relativeLabel={relativeLabel}
        periodStart={bounds.start}
        canGoForward={canGoForward}
        onPrev={onPrevKeep}
        onNext={onNextKeep}
        onHeight={setHeaderHeight}
        compact={compact}
      />

      {showSwitching ? <StatusPill text={loadingText} isDark={isDark} top={topInset} /> : null}

      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        scrollEventThrottle={16}
        onScroll={onScroll}
        onContentSizeChange={(_w, h) => (contentH.current = h)}
        alwaysBounceVertical
        bounces
        showsVerticalScrollIndicator={false}
        overScrollMode="always"
        refreshControl={
          <RefreshControl
            refreshing={pullRefreshing}
            onRefresh={handlePullRefresh}
            tintColor={spinnerColor}
            colors={[spinnerColor]}
            progressViewOffset={topInset}
          />
        }
        // Changing the dates makes cards above grow or shrink (fewer categories, no attention items...).
        // Keep the card you're looking at where it is, instead of letting it slide out of view.
        // It works on the scroll view's direct children, so the sections sit straight in it.
        maintainVisibleContentPosition={{ minIndexForVisible: anchorIdx }}
        contentContainerStyle={[
          styles.container,
          { minHeight: Math.max(viewportH, holdH) || undefined, paddingBottom: bottomSpace, paddingTop: topInset },
        ]}
      >
        {/* <AnimatedCard delay={0} revision={revision}>
          <DashboardAiSummaryButton onPress={() => setSummaryOpen(true)} />
        </AnimatedCard> */}
        {/* Not in a house: how to split costs with others (join with a house code, or start a house).
            It can be closed; Profile always has it. */}
        {!house && joinCard.hidden === false ? (
          <Section onLayout={markTop("join")}>
            <AnimatedCard delay={0} revision={revision}>
              <JoinHouseCard onClose={joinCard.hide} />
            </AnimatedCard>
          </Section>
        ) : null}

        {/* 1. The shown dates at a glance, each against the period before */}
        <Section onLayout={markTop("summary")}>
        <AnimatedCard delay={30} revision={revision}>
          <PeriodSummaryCards
            rangeLabel={rangeMeta.label}
            totalCost={summary.totalCost}
            manualIncome={summary.manualIncome}
            toCome={summary.toCome}
            notConfirmed={summary.notConfirmed}
            perDay={summary.perDay}
            toConfirmCount={summary.toConfirmCount}
            periodFrom={period?.start}
            periodTo={period?.end}
            previous={
              period?.comparison?.prev
                ? {
                    label: compareWith,
                    cost: Number(period.comparison.prev.cost ?? 0),
                    income: Number(period.comparison.prev.income?.manual ?? 0),
                  }
                : null
            }
            hidePaydays={attention.length > 0}
            isCurrent={isCurrent}
          />
        </AnimatedCard>
        </Section>

        {/* 2. What wants a tap now (only for the current dates, and only when there's something) */}
        {attention.length > 0 ? (
          <Reanimated.View entering={sectionIn} exiting={sectionOut} layout={smoothLayout} onLayout={markTop("attention")} collapsable={false} style={{ gap: 10 }}>
            <Text style={[typography.caption1, styles.sectionHeader, { color: T.muted }]}>
              Needs your attention
            </Text>
            <AnimatedCard delay={40} revision={revision}>
              <NeedsAttentionCard items={attention} />
            </AnimatedCard>
          </Reanimated.View>
        ) : null}

        {/* 3. Money in and out for the shown dates: bars per day, then by category or by pay */}
        <Section onLayout={markTop("money")}>
        <Text style={[typography.caption1, styles.sectionHeader, { color: T.muted }]}>
          Money in and out
        </Text>
        <AnimatedCard delay={60} revision={revision}>
          {hasMoneyInOut ? (
            <DashboardBarChart
              data={barData}
              periodWord={periodWord}
              renderBelow={(metric) =>
                metric === "spent" ? (
                  <CategorySectionCard
                    embedded
                    pie={categoryPie}
                    categoryInsights={categoryInsights}
                    periodFrom={period?.start}
                    periodTo={period?.end}
                  />
                ) : (
                  <IncomeBreakdownCard
                    embedded
                    items={period?.incomeByPay ?? []}
                    periodFrom={period?.start}
                    periodTo={period?.end}
                  />
                )
              }
            />
          ) : (
            <View style={[styles.quietCard, { backgroundColor: isDark ? "#1C1C1E" : "#FFFFFF" }]}>
              <Ionicons name="bar-chart-outline" size={20} color={T.muted} />
              <Text style={[typography.subheadline, { color: T.muted, flex: 1 }]}>
                {period ? "Nothing spent or earned in these dates." : "Add costs and income to see where your money goes."}
              </Text>
            </View>
          )}
        </AnimatedCard>
        </Section>

        {/* 4. The bigger picture: not tied to the dates above */}
        <Section onLayout={markTop("goals")}>
        <GoalsCard
          header={
            <Text style={[typography.caption1, styles.sectionHeader, { color: T.muted }]}>
              Your goals
            </Text>
          }
          wrap={(card) => (
            <AnimatedCard delay={80} revision={revision}>
              {card}
            </AnimatedCard>
          )}
        />
        </Section>
        <Section onLayout={markTop("pattern")}>
        <SpendingPatternCard
          header={
            <Text style={[typography.caption1, styles.sectionHeader, { color: T.muted }]}>
              Your spending pattern
            </Text>
          }
          wrap={(card) => (
            <AnimatedCard delay={90} revision={revision}>
              {card}
            </AnimatedCard>
          )}
        />
        </Section>
        <Section onLayout={markTop("bills")}>
        <Text style={[typography.caption1, styles.sectionHeader, { color: T.muted }]}>
          {billsHeading}
        </Text>
        <AnimatedCard delay={100} revision={revision}>
          <BillingSavingsPlannerCard data={period?.billingSavingsPlanner} />
        </AnimatedCard>
        </Section>
        {/* Balances (who owes who) belong to a house; always all-time, not tied to the shown dates */}
        {house ? (
          <Reanimated.View
            layout={smoothLayout}
            onLayout={(e) => {
              balancesY.current = e.nativeEvent.layout.y;
              sectionTops.current.balances = e.nativeEvent.layout.y;
            }}
            collapsable={false}
            style={{ gap: 10 }}
          >
            <Text style={[typography.caption1, styles.sectionHeader, { color: T.muted }]}>
              Balances
            </Text>
            <AnimatedCard delay={110} revision={revision}>
              <DashboardBalancesCard house={house as any} />
            </AnimatedCard>
          </Reanimated.View>
        ) : null}
        {/* <AnimatedCard delay={180} revision={revision}>
          <WidgetStack height={400}>
            <SmartAlertsCard alerts={period?.smartAlerts ?? []} />
            <InsightsGridCard insights={period?.insights ?? []} />
            <IncomeInsightsCard data={period ?? {}} />
          </WidgetStack>
        </AnimatedCard> */}

        <View style={{ flexGrow: 1 }} onLayout={(e) => (naturalEndY.current = e.nativeEvent.layout.y)} />
      </ScrollView>
      <DashboardAiSummaryModal
        open={summaryOpen}
        onClose={() => setSummaryOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: {
    padding: 16,
    gap: 10,
    flexGrow: 1,
  },
  quietCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 16,
    padding: 16,
  },
  sectionHeader: {
    textTransform: "uppercase",
    fontWeight: "700",
    letterSpacing: 0.6,
    marginTop: 14,
    marginLeft: 4,
  },
  emptyState: {
    marginTop: 4,
    paddingHorizontal: 6,
    paddingVertical: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: "800",
  },
  emptySub: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 18,
  },
});