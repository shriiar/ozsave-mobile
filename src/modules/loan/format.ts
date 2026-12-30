// src/modules/loan/format.ts
// Words and numbers for loans, shared by the Balances card rows and the loan sheet.
import type { Loan } from "./api";

export function money(n: number) {
    const v = Number.isFinite(n) ? n : 0;
    return `$${v.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** "$1,000" or "$12.50": no ".00" on whole dollars */
export function moneyShort(n: number) {
    const v = Number.isFinite(n) ? n : 0;
    const whole = Math.abs(v - Math.round(v)) < 0.005;
    return `$${v.toLocaleString("en-AU", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 })}`;
}

export function initials(name: string) {
    return (
        name
            .trim()
            .split(/\s+/g)
            .filter(Boolean)
            .map((p) => p[0])
            .slice(0, 2)
            .join("")
            .toUpperCase() || "?"
    );
}

export const firstName = (n: string) => n.trim().split(/\s+/)[0] || "Them";

/** "1 Mar", or "1 Mar 2028" when it isn't this year. Takes YYYY-MM-DD or an ISO time. */
export function shortDate(when: string | null | undefined) {
    if (!when) return "";
    const d = /^\d{4}-\d{2}-\d{2}$/.test(when) ? new Date(`${when}T12:00:00`) : new Date(when);
    if (Number.isNaN(d.getTime())) return "";
    const sameYear = d.getFullYear() === new Date().getFullYear();
    return d.toLocaleDateString("en-AU", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
}

export const isOpen = (l: Loan) => l.status === "waiting" || l.status === "declined" || l.status === "active";
export const waitingPayback = (l: Loan) => l.paybacks.find((p) => p.status === "waiting") ?? null;

/** "$300 paid back of $1,000 · by 1 Mar" */
export function progressLine(l: Loan) {
    const parts = [l.paidCents > 0 ? `${moneyShort(l.paid)} paid back of ${moneyShort(l.amount)}` : "Nothing paid back yet"];
    if (l.dueDate && l.status === "active") parts.push(`by ${shortDate(l.dueDate)}`);
    return parts.join(" · ");
}

export type RowText = {
    title: string;
    subtitle: string;
    /** what the subtitle means for its colour */
    tone: "muted" | "accent" | "danger";
    amount: number;
    /** colour of the amount */
    amountTone: "green" | "red" | "muted";
};

/** What a loan's row on the Balances card says */
export function rowText(l: Loan): RowText {
    const who = firstName(l.other.name);
    const lending = l.role === "lender";
    const wp = waitingPayback(l);
    switch (l.status) {
        case "waiting":
            return {
                title: l.other.name,
                subtitle: lending ? `Waiting for ${who} to confirm` : "Waiting for you to confirm",
                tone: "muted",
                amount: l.amount,
                amountTone: "muted",
            };
        case "declined":
            return { title: l.other.name, subtitle: `${who} said it's not right · tap to change`, tone: "danger", amount: l.amount, amountTone: "muted" };
        case "repaid":
            return { title: l.other.name, subtitle: "Paid back in full", tone: "muted", amount: l.amount, amountTone: "muted" };
        case "forgiven":
            return {
                title: l.other.name,
                subtitle: lending ? `You let the last ${moneyShort(l.forgiven)} go` : `${who} let the last ${moneyShort(l.forgiven)} go`,
                tone: "muted",
                amount: l.amount,
                amountTone: "muted",
            };
        default: {
            const subtitle = wp
                ? lending
                    ? `${who} says they paid you ${money(wp.amount)}`
                    : `${money(wp.amount)} sent · waiting for ${who}`
                : progressLine(l);
            return {
                title: lending ? `${who} owes you` : `You owe ${who}`,
                subtitle,
                tone: wp && lending ? "accent" : "muted",
                amount: l.left,
                amountTone: lending ? "green" : "red",
            };
        }
    }
}
