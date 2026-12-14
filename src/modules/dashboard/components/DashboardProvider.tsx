import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import DashboardWithHouse from "./DashboardWithHouse";
import { usePeriodDashboard, useDashboardBalances, dashboardKeys } from "../hooks/hook";
import { DashboardApi } from "../api";
import { loadErrorDetail } from "../../../lib/loadError";
import { anchorForRangeSwitch, periodBounds, shiftAnchor, todayYmd, type RangeKey } from "../period";

type House = { _id: string; name: string };

export default function DashboardProvider({ house }: { house: House | null }) {
  const [range, setRange] = useState<RangeKey>("7d");
  const [anchor, setAnchor] = useState(todayYmd());

  const today = useMemo(() => todayYmd(), []);
  // Forward only while the period shown ends before today
  const canGoForward = periodBounds(range, anchor).end < today;

  const period = usePeriodDashboard(range, anchor);
  const balances = useDashboardBalances(!!house);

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

  // Once a period is in, quietly load the one before it, so stepping back is instant
  const queryClient = useQueryClient();
  const loaded = !!period.data && !period.isPlaceholderData;
  useEffect(() => {
    if (!loaded) return;
    const prev = shiftAnchor(range, anchor, -1);
    queryClient.prefetchQuery({
      queryKey: dashboardKeys.period(range, prev),
      queryFn: () => DashboardApi.getPeriod({ range, anchor: prev }),
      staleTime: 5 * 60 * 1000,
    });
  }, [loaded, range, anchor, queryClient]);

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