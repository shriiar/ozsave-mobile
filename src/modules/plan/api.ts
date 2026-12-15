// src/modules/plan/api.ts
//
// Your plan (everyone is on Free for now) and how many receipt scans are left today.
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "../../lib/api";

export type MyPlan = {
    plan: string; // "free"
    name: string; // "Free"
    receiptScans: {
        perDay: number;
        usedToday: number;
        leftToday: number;
    };
};

type ApiEnvelope<T> = { statusCode: number; message: string; data: T };

export const PlanApi = {
    /** GET /plan */
    mine() {
        return apiRequest<ApiEnvelope<MyPlan>>("GET", "/plan").then((r) => r.data);
    },
};

export const PLAN_QUERY_KEY = ["myPlan"] as const;

/** Fresh each time a screen that shows it opens; a scan refreshes it too */
export function useMyPlan(enabled = true) {
    return useQuery({
        queryKey: PLAN_QUERY_KEY,
        queryFn: () => PlanApi.mine(),
        enabled,
        staleTime: 0,
        refetchOnMount: "always",
    });
}

/** "2 scans left today", "1 scan left today", "No scans left today" */
export function scansLeftText(left: number) {
    if (left <= 0) return "No scans left today";
    return `${left} ${left === 1 ? "scan" : "scans"} left today`;
}
