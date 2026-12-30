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

/** Still money to pay back (loans from before could also be waiting or turned down: shown as open) */
export const isOpen = (l: Loan) => l.status === "waiting" || l.status === "declined" || l.status === "active";

/** I added it (a server from before doesn't say: there the lender added every loan) */
export const isMine = (l: Loan) => l.mine ?? l.role === "lender";

/** "Left over from Maple St" / "From Maple St": it came from a house someone left (null otherwise) */
export function fromHouseText(l: Loan) {
    if (!l.fromHouse) return null;
    return l.leftover ? `Left over from ${l.fromHouse}` : `From ${l.fromHouse}`;
}

/** How a loan names the other person: a housemate by first name, anyone else by the name typed ("Mum and Dad") */
export const nameOf = (l: Loan) => (l.outside ? l.other.name.trim() || "Them" : firstName(l.other.name));

/** "You lent Cara $1,000" / "Dana lent you $150"; what was left over when someone left a house:
 *  "Ben owes you $100" / "You owe Ben $100" */
export function loanTitle(l: Loan) {
    if (l.leftover) return l.role === "lender" ? `${nameOf(l)} owes you ${moneyShort(l.amount)}` : `You owe ${nameOf(l)} ${moneyShort(l.amount)}`;
    return l.role === "lender" ? `You lent ${nameOf(l)} ${moneyShort(l.amount)}` : `${nameOf(l)} lent you ${moneyShort(l.amount)}`;
}

export type RowText = {
    title: string;
    subtitle: string;
    /** the big number on the right */
    amount: number;
    /** colour of the amount */
    amountTone: "green" | "red" | "muted";
    /** under the amount: "to come", "to pay", "paid back" */
    caption: string;
};

/** What a loan's row on the Loans card says:
 *  "You lent Cara $1,000 · $300 paid back · by 1 Mar          $700 to come"
 *  "Dana lent you $150 · Pay back by 15 Jan                   $150 to pay" */
export function rowText(l: Loan): RowText {
    const lending = l.role === "lender";
    const title = loanTitle(l);
    if (!isOpen(l)) {
        const subtitle = l.status === "forgiven" && l.forgivenCents > 0 ? `Paid back · the last ${moneyShort(l.forgiven)} was let go` : "Paid back in full";
        return { title, subtitle, amount: l.amount, amountTone: "muted", caption: "paid back" };
    }
    const parts: string[] = [];
    if (l.paidCents > 0) parts.push(`${moneyShort(l.paid)} paid back`);
    if (l.fromHouse) parts.push(fromHouseText(l)!);
    else if (l.outside) parts.push("Only you see this");
    if (l.dueDate) parts.push(parts.length || lending ? `by ${shortDate(l.dueDate)}` : `Pay back by ${shortDate(l.dueDate)}`);
    return {
        title,
        subtitle: parts.length ? parts.join(" · ") : "Nothing paid back yet",
        amount: l.left,
        amountTone: lending ? "green" : "red",
        caption: lending ? "to come" : "to pay",
    };
}
