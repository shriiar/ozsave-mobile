// Voice add under attack: random, hostile and huge sentences must never crash, hang, or produce a field
// the form or the server would refuse. `npm run test:voice`
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSpokenCost, type SpokenContext, type SpokenCost } from "../../src/modules/voice/parseSpokenCost";
import { COST_CATEGORIES } from "../../src/modules/receipt/types";

const CATS: readonly string[] = COST_CATEGORIES;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const baseCtx: SpokenContext = {
  today: new Date(2026, 11, 20, 10, 30),
  meId: "me",
  members: [
    { id: "me", name: "Sam Taylor" },
    { id: "priya", name: "Priya Shah" },
    { id: "liam", name: "Liam O'Brien" },
  ],
  history: [
    { name: "Ampol Fuel", category: "private_transport", count: 6 },
    { name: "Uber Eats", category: "eating_out", count: 5 },
  ],
};

/** Every field must be something the form shows and POST /cost/add accepts */
function checkShape(r: SpokenCost, ctx: SpokenContext, input: string) {
  const why = `for ${JSON.stringify(input.slice(0, 120))}`;
  const ids = new Set(ctx.members.map((m) => m.id));
  if (r.amount !== null) {
    assert.ok(Number.isFinite(r.amount), `amount not finite ${why}`);
    assert.ok(r.amount >= 0.01 && r.amount <= 100000, `amount ${r.amount} out of range ${why}`);
    assert.equal(Math.round(r.amount * 100) / 100, r.amount, `amount ${r.amount} has more than 2 decimals ${why}`);
  }
  if (r.category !== null) assert.ok(CATS.includes(r.category), `category ${r.category} ${why}`);
  assert.ok(r.categoryChoices.length <= 3, `too many choices ${why}`);
  assert.equal(new Set(r.categoryChoices).size, r.categoryChoices.length, `duplicate choices ${why}`);
  for (const c of r.categoryChoices) assert.ok(CATS.includes(c), `choice ${c} ${why}`);
  if (r.category !== null) assert.equal(r.categoryChoices.length, 0, `choices with a sure category ${why}`);
  if (r.name !== null) {
    assert.equal(typeof r.name, "string");
    assert.ok(r.name.length >= 3 && r.name.length <= 20, `name ${JSON.stringify(r.name)} ${why}`);
    assert.equal(r.name, r.name.trim(), `name not trimmed ${why}`);
  }
  if (r.date !== null) {
    assert.match(r.date, /^\d{4}-\d{2}-\d{2}$/, `date ${r.date} ${why}`);
    const d = new Date(`${r.date}T00:00:00`);
    assert.ok(!Number.isNaN(d.getTime()), `date ${r.date} invalid ${why}`);
    assert.equal(ymd(d), r.date, `date ${r.date} doesn't exist ${why}`);
    assert.ok(r.date <= ymd(ctx.today), `date ${r.date} in the future ${why}`);
  }
  if (r.split !== null) {
    assert.ok(r.split.length >= 2, `split of ${r.split.length} ${why}`);
    assert.equal(new Set(r.split).size, r.split.length, `duplicate people ${why}`);
    for (const id of r.split) assert.ok(ids.has(id), `split id ${id} ${why}`);
  }
  if (r.paidBy !== null) assert.ok(ids.has(r.paidBy), `paidBy ${r.paidBy} ${why}`);
  for (const n of r.notes) assert.equal(typeof n, "string");
}

function run(input: string, ctx: SpokenContext = baseCtx, maxMs = 50): SpokenCost {
  const t0 = Date.now();
  const r = parseSpokenCost(input, ctx);
  const ms = Date.now() - t0;
  assert.ok(ms < maxMs, `took ${ms} ms for ${JSON.stringify(input.slice(0, 80))}`);
  checkShape(r, ctx, input);
  return r;
}

// Same every run, so a failure can be replayed
let seed = 20261220;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];

const VOCAB = [
  // numbers and money
  "zero", "one", "two", "four", "twelve", "twenty", "fifty", "ninety", "nine", "hundred", "thousand", "a", "and", "point", "oh",
  "dollars", "bucks", "cents", "$", "$20", "$4.50", "4.50", "20", "0", "0.001", "-20", "1e5", "999999999", "100000", "100000.01",
  "1,200", "12,", "$.", "..", "...", "$$", "-$5", "+5",
  // days
  "yesterday", "today", "last", "friday", "sunday", "on", "the", "12th", "31st", "twelfth", "first", "of", "december", "february",
  "may", "days", "ago", "night", "morning",
  // people
  "split", "with", "between", "among", "everyone", "all", "house", "me", "us", "i", "paid", "by", "priya", "pria", "liam", "leam",
  "sam", "tom", "shared", "halves",
  // places, things, categories
  "7-eleven", "seven", "eleven", "coles", "woolies", "bp", "ampol", "uber", "eats", "gas", "fuel", "petrol", "coffee", "pizza",
  "groceries", "private", "public", "transport", "eating", "out", "category", "other", "rent", "health", "shopping", "bill",
  // noise
  "um", "like", ",", ".", "!", "?", "'s", "it's", "—", "😀", "café", "naïve", "ß", "İ", "​", "‮", "\t", "\n", "%", "&", "|",
  "<script>", "${x}", "\\", "/", "*", "(", ")", "[", "]", "{", "}", "^", "+", "?:", "(?=", "\\b", "|.*",
  // object keys that a careless lookup table would find
  "constructor", "__proto__", "toString", "valueOf", "hasOwnProperty", "prototype",
];

test("5,000 random sentences from app words: never a crash or a bad field", () => {
  for (let i = 0; i < 5000; i++) {
    const n = 1 + Math.floor(rnd() * 14);
    const words = Array.from({ length: n }, () => pick(VOCAB));
    run(words.join(rnd() < 0.8 ? " " : ""));
  }
});

test("2,000 strings of random characters (including control and unpaired surrogates)", () => {
  for (let i = 0; i < 2000; i++) {
    const n = Math.floor(rnd() * 60);
    let s = "";
    for (let k = 0; k < n; k++) {
      const r = rnd();
      s += r < 0.6 ? String.fromCharCode(32 + Math.floor(rnd() * 95)) : r < 0.8 ? String.fromCharCode(Math.floor(rnd() * 0xffff)) : pick(["$", "1", "0", ".", " ", "-"]);
    }
    run(s);
  }
});

test("object keys don't count as number words", () => {
  for (const w of ["constructor", "__proto__", "toString", "valueOf", "hasOwnProperty", "prototype"]) {
    const r = run(`${w} 20 dollars`);
    assert.equal(r.amount, 20, w);
    assert.ok(!/nan/i.test(r.name ?? ""), `${w} became ${r.name}`);
    run(`${w} ${w} ${w}`);
    run(`the ${w}`);
    run(`${w} of december`);
  }
});

test("hostile one-offs", () => {
  const cases = [
    "", " ", "\n\n\n", "$", "$$$$$$", "dollars", "cents", "-20 dollars", "$-5", "$0", "0 dollars", "0.001 dollars", "1e5",
    "1e400 dollars", "Infinity dollars", "NaN dollars", "999999999999999999999 dollars", "100000.01 dollars", "$100,000",
    "point point point", "a hundred thousand thousand", "ninety ninety ninety ninety", "one two three four five six seven",
    "the 0th", "the 99th", "the 31st", "31 february", "february 30", "30th of february", "0 days ago", "9999 days ago",
    "split with", "split with and and and", "with me me me", "paid by", "paid by paid by", "split between me",
    "category", "category other other", "the other day other", "gas gas gas gas", "7-eleven 7-eleven 7-eleven",
    "seven eleven eleven seven", "$20 $30 $40 $50", "20 dollars 30 dollars", "4 dollars 50 cents 3 dollars",
    "<script>alert(1)</script> 20 dollars", "'; DROP TABLE costs; -- 20 dollars", "{\"$gt\": \"\"} 20 dollars",
    "‮slloD 02 eegroc", "\u0000\u0001\u0002 20 dollars", "ＣＯＬＥＳ ２０ ｄｏｌｌａｒｓ", "😀😀😀 20 dollars 😀",
    "coffee\n4.50\nsplit\nwith\npriya", "COFFEE FOUR FIFTY SPLIT WITH PRIYA YESTERDAY",
  ];
  for (const c of cases) run(c);
});

test("money edge values come out in range or not at all", () => {
  assert.equal(run("-20 dollars").amount, 20); // the minus isn't heard as a negative cost
  assert.equal(run("$0").amount, null);
  assert.equal(run("0.001 dollars").amount, null);
  assert.equal(run("100000.01 dollars").amount, null);
  assert.equal(run("$100000").amount, 100000);
  assert.equal(run("1e400 dollars").amount, null);
  assert.equal(run("100000.01 dollars").name, null); // no "100000 01" as a name
});

test("very long input stays fast", () => {
  const long = [
    "a".repeat(100_000),
    "1".repeat(100_000),
    " ".repeat(100_000),
    "with ".repeat(20_000),
    "split with " + "and ".repeat(20_000),
    "split with priya ".repeat(5_000),
    "twenty ".repeat(20_000),
    "four fifty ".repeat(10_000),
    "$20 ".repeat(20_000),
    "7-eleven ".repeat(10_000),
    "on the 12th of december ".repeat(5_000),
    "a-".repeat(50_000),
    "the ".repeat(25_000) + "twelfth",
    "1,".repeat(50_000),
    "$".repeat(100_000),
    ".".repeat(100_000),
    "😀".repeat(50_000),
  ];
  for (const s of long) run(s, baseCtx, 300);
});

test("odd houses: no members, just you, duplicate names, names that are words", () => {
  const houses: SpokenContext["members"][] = [
    [],
    [{ id: "me", name: "Sam" }],
    [{ id: "me", name: "Sam" }, { id: "p1", name: "Priya" }, { id: "p2", name: "Priya" }],
    [{ id: "me", name: "Sam" }, { id: "x", name: "" }, { id: "y", name: "   " }],
    [{ id: "me", name: "Sam" }, { id: "a", name: "And" }, { id: "b", name: "Me" }, { id: "c", name: "Paid" }, { id: "d", name: "A" }],
    [{ id: "me", name: "Sam" }, { id: "e", name: "😀 Emoji" }, { id: "f", name: "José Ñúñez" }, { id: "g", name: "O'Neil-Smith" }],
  ];
  const sentences = ["pizza 30 split with priya", "pizza 30 split with and and me", "paid paid 20", "a paid 20 split with everyone",
    "dinner 40 with josé", "dinner 40 split with o'neil-smith", "pizza 30 split it", "and paid 20"];
  for (const members of houses) {
    for (const meId of ["me", null]) {
      const ctx = { ...baseCtx, members, meId };
      for (const s of sentences) run(s, ctx);
    }
  }
});

test("two housemates with the same first name: neither is guessed", () => {
  const ctx = { ...baseCtx, members: [{ id: "me", name: "Sam" }, { id: "p1", name: "Priya Shah" }, { id: "p2", name: "Priya Patel" }] };
  const r = run("pizza 30 split with priya", ctx);
  assert.ok(!r.split?.includes("p1") && !r.split?.includes("p2"), "picked one Priya at random");
  // Both are offered to pick from instead
  assert.deepEqual(r.nameGuesses[0]?.options.slice().sort(), ["p1", "p2"]);
});

test("bad history from the server can't leak a bad category or name", () => {
  const ctx = {
    ...baseCtx,
    history: [
      { name: "", category: "groceries", count: 1 },
      { name: "Gym", category: "not_a_category", count: 99 },
      { name: "x".repeat(500), category: "shopping", count: 3 },
      { name: "Coffee", category: "", count: 2 },
    ] as SpokenContext["history"],
  };
  for (const s of ["gym 20 dollars", "coffee 5", "x".repeat(40) + " 10 dollars", "nothing known 12 dollars"]) run(s, ctx);
});

test("today on awkward days", () => {
  const days = [
    new Date(2027, 0, 1, 0, 0, 1), // new year, just after midnight
    new Date(2028, 1, 29, 23, 59), // leap day
    new Date(2027, 2, 31, 12), // 31st: "on the 31st" last month doesn't exist (Feb)
    new Date(2026, 3, 5, 2, 30), // around the April DST change in Australia
    new Date(2026, 9, 4, 2, 30), // around the October DST change
  ];
  const sentences = ["kebab 15 yesterday", "kebab 15 on the 31st", "kebab 15 on the 30th", "kebab 15 last sunday",
    "kebab 15 december 31", "kebab 15 31 december", "kebab 15 on february 29", "kebab 15 366 days ago", "kebab 15 on the 1st"];
  for (const today of days) for (const s of sentences) run(s, { ...baseCtx, today });
});
