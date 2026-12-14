import React, { useMemo, useState, useEffect, useRef } from "react";
import Toast from "react-native-toast-message";
import { useQueryClient } from "@tanstack/react-query";
import {
  Animated,
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  Platform,
  LayoutChangeEvent,
} from "react-native";
import { useTheme } from "../../../context/ThemeContext";
import { useScrollToTop } from "../../../hooks/useScrollToTop";
import { useRemountOnThemeRefocus } from "../../../hooks/useRemountOnThemeRefocus";
import { DashboardHeader } from "./period/DashboardHeader";
import type { RangeKey } from "./period/DashboardHeader";
import { DashboardBarChart } from "./period/DashboardBarChart";
import type { BarPoint } from "./period/DashboardBarChart";
import {
  CategoryInsights,
  CategoryPieItem,
  CategorySectionCard,
} from "./period/CategorySectionCard";
import type { IncomeTypeInsights, IncomeTypePieItem } from "./period/IncomeTypeSectionCard";
import { IncomeBreakdownCard } from "./period/IncomeBreakdownCard";
import { PeriodSummaryCards } from "./period/PeriodSummaryCards";
import DashboardBalancesCard from "./period/DashboardBalancesCard";
import { JoinHouseCard } from "./period/JoinHouseCard";
import { TrendVsPreviousCard } from "./period/TrendVsPreviousCard";
import { WidgetStack } from "./period/WidgetStack";
import { SmartAlertsCard } from "./period/SmartAlertsCard";
import { InsightsGridCard } from "./period/InsightsGridCard";
import { IncomeInsightsCard } from "./period/IncomeInsightsCard";
import DashboardAiSummaryButton from "./period/DashboardAiSummaryButton";
import DashboardAiSummaryModal from "./period/DashboardAiSummaryModal";
import { BillingSavingsPlannerCard } from "./period/BillingSavingsPlannerCard";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Reanimated, { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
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

  const scrollRef = useScrollToTop<ScrollView>("/dashboard");
  const remountKey = useRemountOnThemeRefocus();
  const shownErrorRef = useRef<string | null>(null);

  const [revision, setRevision] = useState(0);
  const prevPeriodRef = useRef<any>(null);
  useEffect(() => {
    if (period && period !== prevPeriodRef.current) {
      prevPeriodRef.current = period;
      setRevision((r) => r + 1);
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
    const bg = isDark ? "#0a0a0a" : "#F6F7FB";
    const text = isDark ? "rgba(255,255,255,0.92)" : "#0F172A";
    const muted = isDark ? "rgba(148,163,184,0.82)" : "#64748B";
    return { bg, text, muted };
  }, [isDark]);

  const spinnerColor = isDark ? "rgba(255,255,255,0.92)" : "rgba(15,23,42,0.85)";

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
      await Promise.all([onRefresh(), !house ? queryClient.refetchQueries({ queryKey: ["myJoinRequest"] }) : null]);
    } finally {
      setPullRefreshing(false);
    }
  }

  // Switching period: say what's loading and fade the old numbers back. Wait a beat first so a
  // quick or preloaded period doesn't flash it.
  const [showSwitching, setShowSwitching] = useState(false);
  useEffect(() => {
    if (!isSwitching) {
      setShowSwitching(false);
      return;
    }
    const t = setTimeout(() => setShowSwitching(true), 150);
    return () => clearTimeout(t);
  }, [isSwitching]);
  const contentFade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.timing(contentFade, {
      toValue: showSwitching ? 0.45 : 1,
      duration: showSwitching ? 180 : 220,
      useNativeDriver: true,
    }).start();
  }, [showSwitching, contentFade]);
  const loadingText = `Loading ${relativeLabel.charAt(0).toLowerCase()}${relativeLabel.slice(1)}…`;

  const [viewportH, setViewportH] = useState(0);
  const [headerHeight, setHeaderHeight] = useState(0);
  // The header folds as the page scrolls down and unfolds back at the top
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const topInset = headerHeight + 8;
  const [summaryOpen, setSummaryOpen] = useState(false);
  const onLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (h && h !== viewportH) setViewportH(h);
  };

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

  function toIncomeTypePie(raw: any): IncomeTypePieItem[] {
    if (!Array.isArray(raw)) return [];

    return raw
      .filter((x: any) => x && x.incomeType != null)
      .map((x: any) => ({
        incomeType: String(x.incomeType),
        amount: Number(x.amount ?? 0),
        percent: Number(x.percent ?? 0),
      }));
  }

  const incomeTypePieManual: IncomeTypePieItem[] = useMemo(
    () => toIncomeTypePie(period?.breakdown?.incomeByType?.manual),
    [period]
  );

  const incomeTypePieEstimate: IncomeTypePieItem[] = useMemo(
    () => toIncomeTypePie(period?.breakdown?.incomeByType?.estimate),
    [period]
  );

  const incomeTypeInsightsManual: IncomeTypeInsights | undefined = useMemo(() => {
    const iti = period?.incomeTypeInsights?.manual;
    if (!iti || typeof iti !== "object") return undefined;
    return iti;
  }, [period]);

  const incomeTypeInsightsEstimate: IncomeTypeInsights | undefined = useMemo(() => {
    const iti = period?.incomeTypeInsights?.estimate;
    if (!iti || typeof iti !== "object") return undefined;
    return iti;
  }, [period]);

  const summary = useMemo(() => {
    return {
      totalCost: Number(period?.summary?.cost ?? 0),
      manualIncome: Number(period?.summary?.income?.manual ?? 0),
      estimatedIncome: Number(period?.summary?.income?.estimate ?? 0),
    };
  }, [period]);

  return (
    <View key={remountKey} style={[styles.screen, { backgroundColor: T.bg }]} onLayout={onLayout}>
      <DashboardHeader
        range={range}
        onRangeChange={onRangeChange}
        dateLabel={dateLabel}
        relativeLabel={relativeLabel}
        periodStart={bounds.start}
        canGoForward={canGoForward}
        onPrev={onPrev}
        onNext={onNext}
        scrollY={scrollY}
        onHeight={setHeaderHeight}
      />

      {showSwitching ? (
        <View pointerEvents="none" style={[styles.switchingWrap, { top: topInset }]}>
          <View
            style={[styles.switchingPill, { backgroundColor: isDark ? "rgba(44,44,46,0.96)" : "rgba(255,255,255,0.97)" }]}
            accessibilityLiveRegion="polite"
            accessibilityLabel={loadingText}
          >
            <ActivityIndicator size="small" color={spinnerColor} />
            <Text style={[typography.footnoteEmphasized, { color: T.text }]}>{loadingText}</Text>
          </View>
        </View>
      ) : null}

      <Reanimated.ScrollView
        ref={scrollRef as any}
        onScroll={onScroll}
        style={{ flex: 1 }}
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        scrollEventThrottle={16}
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
        contentContainerStyle={[
          styles.container,
          { minHeight: viewportH || undefined, paddingBottom: bottomSpace, paddingTop: topInset },
        ]}
      >
        <Animated.View style={{ opacity: contentFade, gap: 10 }}>
        {/* <AnimatedCard delay={0} revision={revision}>
          <DashboardAiSummaryButton onPress={() => setSummaryOpen(true)} />
        </AnimatedCard> */}

        {/* Not in a house: how to split costs with others (join with a house code, or start a house) */}
        {!house ? (
          <AnimatedCard delay={0} revision={revision}>
            <JoinHouseCard />
          </AnimatedCard>
        ) : null}

        <AnimatedCard delay={30} revision={revision}>
          <PeriodSummaryCards
            rangeLabel={rangeMeta.label}
            totalCost={summary.totalCost}
            manualIncome={summary.manualIncome}
            estimatedIncome={summary.estimatedIncome}
            periodFrom={period?.start}
            periodTo={period?.end}
          />
        </AnimatedCard>

        <Text style={[typography.caption1, styles.sectionHeader, { color: T.muted }]}>
          Trends
        </Text>

        <AnimatedCard delay={60} revision={revision}>
          <DashboardBarChart data={barData} />
        </AnimatedCard>

        <Text style={[typography.caption1, styles.sectionHeader, { color: T.muted }]}>
          Bills
        </Text>

        <AnimatedCard delay={90} revision={revision}>
          <BillingSavingsPlannerCard data={period?.billingSavingsPlanner} />
        </AnimatedCard>

        {/* Balances (who owes who) belong to a house */}
        {house ? (
          <>
            <Text style={[typography.caption1, styles.sectionHeader, { color: T.muted }]}>
              Balances
            </Text>

            {/* Who owes who (always all-time, not tied to the selected range) */}
            <AnimatedCard delay={105} revision={revision}>
              <DashboardBalancesCard house={house as any} />
            </AnimatedCard>
          </>
        ) : null}

        <Text style={[typography.caption1, styles.sectionHeader, { color: T.muted }]}>
          Breakdown
        </Text>

        <AnimatedCard delay={120} revision={revision}>
          <CategorySectionCard
            pie={categoryPie}
            categoryInsights={categoryInsights}
            periodFrom={period?.start}
            periodTo={period?.end}
          />
        </AnimatedCard>

        <Text style={[typography.caption1, styles.sectionHeader, { color: T.muted }]}>
          Income
        </Text>

        <AnimatedCard delay={150} revision={revision}>
          <IncomeBreakdownCard
            received={incomeTypePieManual}
            expected={incomeTypePieEstimate}
            receivedInsights={incomeTypeInsightsManual}
            expectedInsights={incomeTypeInsightsEstimate}
            periodFrom={period?.start}
            periodTo={period?.end}
          />
        </AnimatedCard>

        <AnimatedCard delay={180} revision={revision}>
          <TrendVsPreviousCard
            previousLabel={previousLabel}
            summary={
              period?.summary ?? {
                cost: 0,
                income: { manual: 0, estimate: 0 },
                netConfirmed: 0,
              }
            }
            comparison={period?.comparison ?? null}
          />
        </AnimatedCard>

        {/* <AnimatedCard delay={180} revision={revision}>
          <WidgetStack height={400}>
            <SmartAlertsCard alerts={period?.smartAlerts ?? []} />
            <InsightsGridCard insights={period?.insights ?? []} />
            <IncomeInsightsCard data={period ?? {}} />
          </WidgetStack>
        </AnimatedCard> */}

        {!period ? (
          <AnimatedCard delay={0} revision={revision}>
            <View style={styles.emptyState}>
              <Text style={[styles.emptyTitle, { color: T.text }]}>No analytics yet</Text>
              <Text style={[styles.emptySub, { color: T.muted }]}>
                Start adding costs and income to see your dashboard fill up.
              </Text>
            </View>
          </AnimatedCard>
        ) : null}

        </Animated.View>

        <View style={{ flexGrow: 1 }} />
      </Reanimated.ScrollView>
      <DashboardAiSummaryModal
        open={summaryOpen}
        onClose={() => setSummaryOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  switchingWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    paddingTop: 6,
    zIndex: 15,
  },
  switchingPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  container: {
    padding: 16,
    gap: 10,
    flexGrow: 1,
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