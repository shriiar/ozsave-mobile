import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import DashboardWithHouse from "./DashboardWithHouse";
import { usePeriodDashboard, useDashboardBalances, dashboardKeys } from "../hooks/hook";
import { DashboardApi } from "../api";
import { loadErrorDetail } from "../../../lib/loadError";
import { anchorForRangeSwitch, periodBounds, shiftAnchor, todayYmd, type RangeKey } from "../period";
import { useWidgetSync } from "../../widget/useWidgetSync";

type House = { _id: string; name: string };

const RANGES: RangeKey[] = ["7d", "14d", "30d"];

export default function DashboardProvider({ house }: { house: House | null }) {
  const [range, setRange] = useState<RangeKey>("7d");
  const [anchor, setAnchor] = useState(todayYmd());

  const today = useMemo(() => todayYmd(), []);
  // Forward only while the period shown ends before today
  const canGoForward = periodBounds(range, anchor).end < today;

  const period = usePeriodDashboard(range, anchor);
  const balances = useDashboardBalances(!!house);
  // The Home Screen widget shows this week whatever period is on screen
  useWidgetSync(!!house);

  const isError = period.isError || balances.isError;
  const isFetching = period.isFetching || balances.isFetching;

  const onRefresh = useCallback(async () => {
    await Promise.all([period.refetch(), balances.refetch()]);
  }, [period, balances]);

  const onPrev = useCallback(() => {
    setAnchor((prev) => shiftAnchor(range, prev, -1));
  }, [range]);

  const onNext = useCallback(() => {
    setAnchor((prev) => {
      if (periodBounds(range, prev).end >= today) return prev;
      const next = shiftAnchor(range, prev, 1);
      return next > today ? today : next;
    });
  }, [range, today]);

  // Switching Week / 2 weeks / Month stays in the period you're looking at, instead of jumping to today
  const onRangeChange = useCallback(
    (next: RangeKey) => {
      if (next === range) return;
      setAnchor(anchorForRangeSwitch(range, next, anchor, todayYmd()));
      setRange(next);
    },
    [range, anchor],
  );

  // Once a period is in, quietly load where a tap can go next: the dates before, the dates after (if
  // they've started), and the same dates as Week / 2 weeks / Month. Then those taps are instant.
  const queryClient = useQueryClient();
  const loaded = !!period.data && !period.isPlaceholderData;
  useEffect(() => {
    if (!loaded) return;
    const today = todayYmd();
    const next: [RangeKey, string][] = [[range, shiftAnchor(range, anchor, -1)]];
    if (canGoForward) {
      // as onNext moves it: never past today
      const after = shiftAnchor(range, anchor, 1);
      next.push([range, after > today ? today : after]);
    }
    for (const other of RANGES) {
      if (other !== range) next.push([other, anchorForRangeSwitch(range, other, anchor, today)]);
    }
    for (const [r, a] of next) {
      queryClient.prefetchQuery({
        queryKey: dashboardKeys.period(r, a),
        queryFn: () => DashboardApi.getPeriod({ range: r, anchor: a }),
        staleTime: 5 * 60 * 1000,
      });
    }
  }, [loaded, range, anchor, canGoForward, queryClient]);

  return (
    <DashboardWithHouse
      house={house}
      range={range}
      anchor={anchor}
      canGoForward={canGoForward}
      period={period.data ?? null}
      balances={balances.data ?? null}
      error={isError ? loadErrorDetail(period.error || balances.error) : null}
      isFetching={isFetching}
      isSwitching={period.isPlaceholderData}
      onRefresh={onRefresh}
      onPrev={onPrev}
      onNext={onNext}
      onRangeChange={onRangeChange}
    />
  );
}