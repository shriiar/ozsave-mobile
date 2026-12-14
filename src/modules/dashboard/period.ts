// src/modules/dashboard/period.ts
// The dashboard's periods worked out on the phone, with the same rules as the server
// (user-analytics.service: getWeekKeys / getFortnightKeys / getMonthKeys), so the header
// can show where you're going the moment you tap, before the numbers arrive.
export type RangeKey = "7d" | "14d" | "30d";

export function toYmd(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function fromYmd(ymd: string) {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function todayYmd() {
  return toYmd(new Date());
}

/** Monday..Sunday week containing the day; two weeks ending with that week; or its calendar month. */
export function periodBounds(range: RangeKey, anchor: string): { start: string; end: string } {
  const a = fromYmd(anchor);
  if (range === "30d") {
    return {
      start: toYmd(new Date(a.getFullYear(), a.getMonth(), 1)),
      end: toYmd(new Date(a.getFullYear(), a.getMonth() + 1, 0)),
    };
  }
  const sinceMonday = (a.getDay() + 6) % 7;
  const sunday = new Date(a.getFullYear(), a.getMonth(), a.getDate() - sinceMonday + 6);
  const days = range === "7d" ? 7 : 14;
  const start = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() - (days - 1));
  return { start: toYmd(start), end: toYmd(sunday) };
}

/** The anchor one period earlier (step -1) or later (+1). Months move by calendar month, never by 30 days. */
export function shiftAnchor(range: RangeKey, anchor: string, step: -1 | 1) {
  const a = fromYmd(anchor);
  if (range === "30d") return toYmd(new Date(a.getFullYear(), a.getMonth() + step, 1));
  const days = range === "7d" ? 7 : 14;
  return toYmd(new Date(a.getFullYear(), a.getMonth(), a.getDate() + step * days));
}

/**
 * Where to land when you switch Week / 2 weeks / Month: stay in the period you're looking at.
 * - If that period includes today, show today's week, fortnight or month, as before.
 * - Otherwise start at its beginning: a month's first week (the week holding the 1st) or first
 *   fortnight, a fortnight's first week, or the fortnight that starts with the week you're on.
 * - Going up to Month picks the month the period's first week ends in, so Month -> Week -> Month
 *   comes back to the same month.
 * Never lands after today.
 */
export function anchorForRangeSwitch(from: RangeKey, to: RangeKey, anchor: string, today: string) {
  const b = periodBounds(from, anchor);
  if (b.start <= today && today <= b.end) return today;
  const s = fromYmd(b.start);
  const addDays = (n: number) => toYmd(new Date(s.getFullYear(), s.getMonth(), s.getDate() + n));
  let next: string;
  if (to === "30d") {
    // A week or fortnight starts on a Monday; its first Sunday says which month it belongs to
    next = from === "30d" ? b.start : addDays(6);
  } else if (to === "7d") {
    next = b.start;
  } else {
    // A fortnight is two weeks ending with the anchor's week, so step a week on from the start
    next = addDays(7);
  }
  return next > today ? today : next;
}
