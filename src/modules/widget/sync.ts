// src/modules/widget/sync.ts
// Hands the Home Screen widget its numbers. The widget (targets/widget) can't reach the server: it only
// reads one JSON string the app keeps in the shared App Group, so the app writes it whenever the
// dashboard's data comes in and tells iOS to redraw the widget.
import { WidgetBridge } from "../../../modules/widget-bridge";

/** Same group as app.json ios.entitlements and targets/widget/Summary.swift */
const APP_GROUP = "group.com.shriiar.ozsave";
const KEY = "summary";

export type WidgetBill = { name: string; date: string; amount: number; category: string | null };
export type WidgetBalance = { name: string; amount: number; owe: boolean };
export type WidgetGoal = {
    name: string;
    icon: string | null;
    saved: number;
    target: number;
    perPay: number | null;
    deadline: string;
};
export type WidgetCategory = { key: string; label: string; amount: number };

/** Must match `Summary` in targets/widget/Summary.swift */
export type WidgetSummary = {
    v: 1;
    weekStart: string;
    weekEnd: string;
    spent: number;
    income: number;
    leftOver: number;
    inHouse: boolean;
    bills: WidgetBill[];
    balances: WidgetBalance[];
    goals: WidgetGoal[];
    topSpend: WidgetCategory[];
};

let lastWritten: string | null = null;

/** Writes only when something changed, so the widget isn't redrawn for nothing */
export function writeWidgetSummary(summary: WidgetSummary) {
    if (!WidgetBridge) return;
    const json = JSON.stringify(summary);
    if (json === lastWritten) return;
    try {
        WidgetBridge.setSummary(APP_GROUP, KEY, json);
        lastWritten = json;
    } catch {
        // A build without the widget extension: nothing to update
    }
}

/** Signing out: the widget goes back to "Open OzSave", so the next person doesn't see this account */
export function clearWidgetSummary() {
    if (!WidgetBridge) return;
    lastWritten = null;
    try {
        WidgetBridge.setSummary(APP_GROUP, KEY, null);
    } catch {
        // as above
    }
}
