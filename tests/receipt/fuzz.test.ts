// The receipt reader under attack: garbage photos, hostile Apple Intelligence output and huge receipts must
// never crash, hang, leak a card number, or produce an item POST /cost/add would refuse. `npm run test:receipt`
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildReading, type AiOutcome } from "../../src/modules/receipt/pipeline";
import { joinPictures } from "../../src/modules/receipt/combine";
import { COST_CATEGORIES } from "../../src/modules/receipt/types";

const CATS: readonly string[] = COST_CATEGORIES;
const today = (() => {
  const d = new Date(Date.now() + 36 * 3600 * 1000); // the reader allows a day and a half of slack for time zones
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
})();

function checkReading(lines: string[], ai: AiOutcome | null, maxMs = 1000) {
  const t0 = Date.now();
  const r = buildReading(lines, null, ai);
  const ms = Date.now() - t0;
  const why = `(${lines.length} lines: ${JSON.stringify(lines.slice(0, 4)).slice(0, 120)})`;
  assert.ok(ms < maxMs, `took ${ms} ms ${why}`);
  for (const it of [...r.items, ...r.suggestions]) {
    assert.equal(typeof it.name, "string", `name type ${why}`);
    assert.ok(it.name.length >= 3 && it.name.length <= 20, `name ${JSON.stringify(it.name)} ${why}`);
    assert.ok(Number.isFinite(it.amount) && it.amount >= 0.01 && it.amount <= 100000, `amount ${it.amount} ${why}`);
    assert.equal(Math.round(it.amount * 100) / 100, it.amount, `amount ${it.amount} decimals ${why}`);
    assert.ok(CATS.includes(it.category), `category ${it.category} ${why}`);
  }
  if (r.date !== null) {
    assert.match(r.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(r.date <= today, `future date ${r.date} ${why}`);
  }
  for (const n of [r.total, r.itemsSum, r.calculatedTotal, r.adjustmentsSum]) {
    assert.ok(n === null || Number.isFinite(n), `not a number ${n} ${why}`);
  }
  // Card numbers never reach anything shown or saved
  const shown = [r.store ?? "", ...r.items.map((i) => i.name), ...r.suggestions.map((s) => s.name), ...r.warnings].join(" | ");
  assert.ok(!/\b(?:\d[ -]?){13,19}\b/.test(shown.replace(/\b\d{1,6}(?:\.\d{2})?\b/g, "")), `card number shown ${why}: ${shown.slice(0, 200)}`);
  return r;
}

let seed = 4242;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];

const PIECES = [
  "COLES", "WOOLWORTHS", "7-ELEVEN", "AMPOL", "TOTAL", "SUBTOTAL", "GST", "INCL", "CHANGE", "CASH", "EFTPOS", "VISA", "**** 1234",
  "4111 1111 1111 1111", "MILK 3L", "BREAD", "U91 PUMP 3", "DISCOUNT", "-2.00", "2 @ 1.50", "x2", "3.00", "12.99", "0.00",
  "99999.99", "100000.01", "1,234.56", "$5", "-", "~~~", "|||", "*", "#", "15/12/2026", "31/12/2099", "2026-12-15", "00/00/0000",
  "TAX INVOICE", "ABN 12 345 678 901", "THANK YOU", "😀", "Ünïcödé", "‮RTL", "<script>", "constructor", "__proto__", "NaN",
  "Infinity", "1e400", "", " ", "\t",
];

test("3,000 random receipts from receipt-like pieces", () => {
  for (let i = 0; i < 3000; i++) {
    const lines = Array.from({ length: Math.floor(rnd() * 30) }, () =>
      Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => pick(PIECES)).join(rnd() < 0.7 ? "   " : " ")
    );
    checkReading(lines, null);
  }
});

test("1,000 receipts of random characters", () => {
  for (let i = 0; i < 1000; i++) {
    const lines = Array.from({ length: Math.floor(rnd() * 20) }, () => {
      let s = "";
      for (let k = 0; k < Math.floor(rnd() * 40); k++) s += String.fromCharCode(rnd() < 0.8 ? 32 + Math.floor(rnd() * 95) : Math.floor(rnd() * 0xffff));
      return s;
    });
    checkReading(lines, null);
  }
});

test("hostile Apple Intelligence output is tidied or dropped", () => {
  const lines = ["COLES", "MILK   3.00", "BREAD   4.00", "TOTAL   7.00"];
  const raws: any[] = [
    {},
    { items: null },
    { items: "not a list" },
    { items: [null, 1, "x", [], {}] },
    { items: [{ name: { evil: true }, amount: "abc", category: 5 }] },
    { items: [{ name: "Milk", amount: -3 }, { name: "Bread", amount: NaN }, { name: "Eggs", amount: Infinity }] },
    { items: [{ name: "Milk", amount: 1e308 }, { name: "Bread", amount: "1e400" }, { name: "x".repeat(10000), amount: 3 }] },
    { items: [{ name: "", amount: 3 }, { name: "  ", amount: 4 }, { name: "\u0000\u0001", amount: 7 }] },
    { items: [{ name: "Milk", amount: 3, category: "__proto__" }, { name: "Bread", amount: 4, category: "constructor" }] },
    { items: [{ name: "Milk", amount: 3.005 }, { name: "Bread", amount: "4,00" }], total: "seven" },
    { items: Array.from({ length: 5000 }, (_, i) => ({ name: `Item ${i}`, amount: 0.01 })), total: 50 },
    { date: "2099-01-01", store: "<script>alert(1)</script>", items: [{ name: "Milk", amount: 3 }] },
    { date: "not a date", store: { x: 1 }, items: [{ name: "Milk", amount: 3 }], adjustments: [{ label: null, amount: "x" }] },
    { refund: true, items: [{ name: "Milk", amount: 3 }] },
    { loose: [{ text: 5, amount: "q" }], items: [] },
  ];
  for (const raw of raws) checkReading(lines, { ok: true, seconds: 1, raw }, 3000);
  checkReading(lines, { ok: false, reason: "x".repeat(100000) });
});

test("card numbers in every shape stay out of the items", () => {
  const cards = ["4111 1111 1111 1111", "4111-1111-1111-1111", "4111111111111111", "VISA ....1111", "************1111",
    "MASTERCARD XXXX XXXX XXXX 1234", "CARD 4111111111111111 12.00", "AMEX 3782 822463 10005"];
  for (const c of cards) {
    checkReading(["COLES", "MILK   3.00", c, "TOTAL   3.00"], null);
    checkReading(["COLES", `${c}   5.00`, "TOTAL   5.00"], null);
  }
});

test("huge receipts stay fast", () => {
  const big = Array.from({ length: 2000 }, (_, i) => `ITEM ${i}   ${(i % 50) + 0.99}`);
  checkReading(["COLES", ...big, "TOTAL   99999.99"], null, 5000);
  checkReading(Array.from({ length: 5000 }, () => "TOTAL   1.00"), null, 5000);
  checkReading(["x".repeat(200000)], null, 3000);
  checkReading(Array.from({ length: 3000 }, () => "1.00"), null, 5000);
});

test("joining two pictures of garbage never crashes", () => {
  for (let i = 0; i < 500; i++) {
    const a = Array.from({ length: Math.floor(rnd() * 15) }, () => pick(PIECES));
    const b = Array.from({ length: Math.floor(rnd() * 15) }, () => pick(PIECES));
    const joined = joinPictures(a, b);
    assert.ok(Array.isArray(joined));
    checkReading(joined, null);
  }
  joinPictures([], []);
  joinPictures(Array(2000).fill("MILK 3.00"), Array(2000).fill("MILK 3.00"));
});
