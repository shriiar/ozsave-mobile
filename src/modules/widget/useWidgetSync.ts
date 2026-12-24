// src/modules/widget/useWidgetSync.ts
// Keeps the Home Screen widget in step with the dashboard. It asks for the same data the dashboard
// already loads (this week, this month, balances, goals), so it shares the cache and rarely adds a request.
// Adding or changing a cost refreshes those through invalidateDashboard, and the widget follows.
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { DashboardApi, type BillOccurrence, type PeriodDashboardResponse } from "../dashboard/api";
import { dashboardKeys, useDashboardBalances, usePeriodDashboard } from "../dashboard/hooks/hook";
import { periodBounds, toYmd, todayYmd } from "../dashboard/period";
import { catLabel } from "../dashboard/components/period/CategorySectionCard";
import { useGoals } from "../goals/api";
import { writeWidgetSummary, type WidgetBill, type WidgetSummary } from "./sync";

const MAX_BILLS = 4;

function firstOfNextMonth(today: string) {
    const [y, m] = today.split("-").map(Number);
    return toYmd(new Date(y, m, 1));
}

function firstName(name?: string, email?: string) {
    const n = (name ?? "").trim();
    if (n) return n.split(/\s+/)[0];
    const e = (email ?? "").split("@")[0];
    return e || "Housemate";
}

function upcomingBills(periods: (PeriodDashboardResponse | undefined)[], today: string): WidgetBill[] {
    const seen = new Set<string>();
    const out: WidgetBill[] = [];
    for (const p of periods) {
        for (const b of (p?.billingSavingsPlanner?.bills?.upcoming ?? []) as BillOccurrence[]) {
            if (!b?.date || b.date < today) continue;
            const id = `${b.name}|${b.date}`;
            if (seen.has(id)) continue;
            seen.add(id);
            out.push({ name: b.name, date: b.date, amount: Number(b.amount) || 0, category: b.category ?? null });
        }
    }
    return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).slice(0, MAX_BILLS);
}

export function useWidgetSync(inHouse: boolean) {
    const today = todayYmd();
    const week = usePeriodDashboard("7d", today);
    const month = usePeriodDashboard("30d", today);
    const balances = useDashboardBalances(inHouse);
    const goals = useGoals();

    // Near the end of the month this month's bills run out: look at next month's too
    const thisMonthLeft = (month.data?.billingSavingsPlanner?.bills?.upcoming ?? []).filter((b) => b.date >= today).length;
    const nextAnchor = firstOfNextMonth(today);
    const needNext = !!month.data && !month.isPlaceholderData && thisMonthLeft < MAX_BILLS;
    const nextMonth = useQuery<PeriodDashboardResponse>({
        queryKey: dashboardKeys.period("30d", nextAnchor),
        queryFn: () => DashboardApi.getPeriod({ range: "30d", anchor: nextAnchor }),
        enabled: needNext,
        staleTime: 5 * 60 * 1000,
        gcTime: 30 * 60 * 1000,
        retry: 1,
    });

    const weekReady = !!week.data && !week.isPlaceholderData;
    const monthReady = (!!month.data && !month.isPlaceholderData) || month.isError;
    const nextReady = !needNext || !!nextMonth.data || nextMonth.isError;
    const balancesReady = !inHouse || !!balances.data || balances.isError;
    const goalsReady = !!goals.data || goals.isError;
    const ready = weekReady && monthReady && nextReady && balancesReady && goalsReady;

    useEffect(() => {
        if (!ready || !week.data) return;
        const w = week.data;
        const bounds = periodBounds("7d", today);

        const b = inHouse ? balances.data : undefined;
        const rows = [
            ...(b?.youOwe ?? []).map((r) => ({ name: firstName(r.name, r.email), amount: r.amount, owe: true })),
            ...(b?.owedToYou ?? []).map((r) => ({ name: firstName(r.name, r.email), amount: r.amount, owe: false })),
        ]
            .filter((r) => r.amount >= 0.01)
            .sort((x, y) => y.amount - x.amount)
            .slice(0, 2);

        const goalList = (goals.data?.goals ?? [])
            .filter((g) => g.state !== "past")
            .sort((x, y) => (x.deadline < y.deadline ? -1 : x.deadline > y.deadline ? 1 : 0))
            .slice(0, 2)
            .map((g) => ({
                name: g.name,
                icon: g.icon ?? null,
                saved: g.saved,
                target: g.target,
                perPay: g.perPay ?? null,
                deadline: g.deadline,
            }));

        const topSpend = [...(w.breakdown?.costByCategory ?? [])]
            .filter((c) => c.amount > 0)
            .sort((x, y) => y.amount - x.amount)
            .slice(0, 3)
            .map((c) => ({ key: String(c.category ?? "").toLowerCase(), label: catLabel(c.category), amount: c.amount }));

        const summary: WidgetSummary = {
            v: 1,
            weekStart: bounds.start,
            weekEnd: bounds.end,
            spent: w.summary?.cost ?? 0,
            income: w.summary?.income?.manual ?? 0,
            leftOver: w.summary?.netConfirmed ?? 0,
            inHouse,
            bills: upcomingBills([month.data, nextMonth.data], today),
            balances: rows,
            goals: goalList,
            topSpend,
        };
        writeWidgetSummary(summary);
    }, [ready, today, inHouse, week.data, month.data, nextMonth.data, balances.data, goals.data]);
}
