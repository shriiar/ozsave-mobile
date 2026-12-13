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
