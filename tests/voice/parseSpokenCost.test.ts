// Voice add: one sentence in, the Add cost form's fields out. `npm run test:voice`
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSpokenCost, type SpokenContext } from "../../src/modules/voice/parseSpokenCost";

// Sunday 20 December 2026, mid-morning
const ctx: SpokenContext = {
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
    { name: "Gym", category: "health", count: 4 },
    { name: "Kebab", category: "eating_out", count: 3 },
    { name: "Bin bags", category: "shopping", count: 2 },
  ],
};
const parse = (s: string, c: Partial<SpokenContext> = {}) => parseSpokenCost(s, { ...ctx, ...c });

test("the example: 7-Eleven gas, $20, private transport", () => {
  const r = parse("7-Eleven gas $20 private transport");
  assert.equal(r.amount, 20);
  assert.equal(r.category, "private_transport");
  assert.equal(r.name, "7-Eleven gas");
  assert.equal(r.split, null);
  assert.equal(r.date, null);
});

test("said out loud: seven eleven, twenty dollars, no category said", () => {
  const r = parse("seven eleven gas twenty dollars");
  assert.equal(r.amount, 20);
  assert.equal(r.name, "7-Eleven gas");
  assert.equal(r.category, "private_transport"); // gas at a servo is fuel
});

test("messy speech", () => {
  const r = parse("um so I got gas at seven eleven, like twenty bucks");
  assert.equal(r.amount, 20);
  assert.equal(r.name, "7-Eleven gas");
  assert.equal(r.category, "private_transport");
});

test("amounts said like prices", () => {
  assert.equal(parse("coffee four fifty").amount, 4.5);
  assert.equal(parse("coffee $4.50").amount, 4.5);
  assert.equal(parse("coffee four dollars fifty").amount, 4.5);
  assert.equal(parse("coffee 4 dollars and 50 cents").amount, 4.5);
  assert.equal(parse("lunch twelve ninety nine").amount, 12.99);
  assert.equal(parse("phone case twenty five dollars").amount, 25);
  assert.equal(parse("couch a hundred and twenty dollars").amount, 120);
  assert.equal(parse("flights one thousand two hundred dollars").amount, 1200);
  assert.equal(parse("rent $1,200").amount, 1200);
  assert.equal(parse("parking 50 cents").amount, 0.5);
  assert.equal(parse("uber eats 23").amount, 23);
});

test("how many is not the price", () => {
  const r = parse("2 coffees 9 dollars");
  assert.equal(r.amount, 9);
  assert.equal(r.category, "eating_out");
  assert.equal(parse("two coffees nine").amount, 9);
});

test("fuel grades aren't prices", () => {
  const r = parse("ampol u98 70 dollars");
  assert.equal(r.amount, 70);
  assert.equal(r.category, "private_transport");
  assert.equal(parse("premium 98 at bp 60").amount, 60);
});

test("no amount said", () => {
  const r = parse("groceries at coles");
  assert.equal(r.amount, null);
  assert.match(r.notes[0], /didn’t catch an amount/);
  assert.equal(r.category, "groceries");
});

test("two amounts: the first is used and it says so", () => {
  const r = parse("coffee $4.50 and bread $3");
  assert.equal(r.amount, 4.5);
  assert.ok(r.notes.some((n) => /more than one amount/.test(n)));
});

test("days: yesterday, last Friday, the 12th, 3 days ago", () => {
  assert.equal(parse("kebab 15 yesterday").date, "2026-12-19");
  assert.equal(parse("kebab 15 last night").date, "2026-12-19");
  assert.equal(parse("kebab 15 day before yesterday").date, "2026-12-18");
  assert.equal(parse("kebab 15 last friday").date, "2026-12-18");
  assert.equal(parse("kebab 15 on friday").date, "2026-12-18");
  assert.equal(parse("kebab 15 last sunday").date, "2026-12-13"); // said on a Sunday
  assert.equal(parse("kebab 15 3 days ago").date, "2026-12-17");
  assert.equal(parse("kebab 15 on the 12th").date, "2026-12-12");
  assert.equal(parse("kebab 15 on the twelfth").date, "2026-12-12");
  assert.equal(parse("kebab 15 on the 28th").date, "2026-11-28"); // still to come this month: last month
  assert.equal(parse("kebab 15 on 3 december").date, "2026-12-03");
  assert.equal(parse("kebab 15 dollars december 30").date, "2025-12-30"); // never in the future
  assert.equal(parse("kebab 15 today").date, "2026-12-20");
  assert.equal(parse("kebab 15").date, null);
});

test("a day isn't the price", () => {
  const r = parse("kebab on the 12th 15 dollars");
  assert.equal(r.amount, 15);
  assert.equal(r.date, "2026-12-12");
  assert.equal(r.name, "Kebab");
});

test("split with one housemate: you and them", () => {
  const r = parse("pizza 30 split with priya");
  assert.deepEqual(r.split, ["me", "priya"]);
  assert.equal(r.paidBy, null);
  assert.equal(r.name, "Pizza");
  assert.equal(r.category, "eating_out");
});

test("split with a misheard name", () => {
  assert.deepEqual(parse("pizza 30 split with pria").split, ["me", "priya"]);
  assert.deepEqual(parse("pizza 30 split with leam and priya").split, ["me", "liam", "priya"]);
});

test("split between others only", () => {
  assert.deepEqual(parse("pizza 30 split between liam and priya").split, ["liam", "priya"]);
  assert.deepEqual(parse("pizza 30 shared between liam and me").split, ["me", "liam"]);
});

test("split with everyone", () => {
  assert.deepEqual(parse("toilet paper 12 dollars split with everyone").split, ["me", "priya", "liam"]);
  assert.deepEqual(parse("bin bags 6 dollars for the house").split, ["me", "priya", "liam"]);
  assert.deepEqual(parse("bin bags 6 dollars split it").split, ["me", "priya", "liam"]);
});

test("someone else paid", () => {
  const r = parse("liam paid 80 for groceries at woolies");
  assert.equal(r.paidBy, "liam");
  assert.deepEqual(r.split, ["me", "priya", "liam"]);
  assert.equal(r.amount, 80);
  assert.equal(r.category, "groceries");
  assert.equal(parse("groceries 80 paid by priya").paidBy, "priya");
});

test("a name not in the house", () => {
  const r = parse("dinner 40 split with tom");
  assert.deepEqual(r.unknownNames, ["Tom"]);
  assert.equal(r.split, null);
  // Not anyone: everyone is offered to pick from, nobody is added on a guess
  assert.equal(r.nameGuesses.length, 1);
  assert.equal(r.nameGuesses[0].role, "split");
  assert.ok(r.nameGuesses[0].options.length > 0);
});

test("'with' that isn't about people", () => {
  const r = parse("coffee with oat milk 6 dollars");
  assert.equal(r.split, null);
  assert.equal(r.category, "eating_out");
});

test("no housemates: splitting is ignored", () => {
  const r = parse("pizza 30 split with priya", { members: [{ id: "me", name: "Sam" }] });
  assert.equal(r.split, null);
});

test("your own habit decides the category, and its spelling the name", () => {
  const r = parse("ampol fuel 65");
  assert.equal(r.name, "Ampol Fuel");
  assert.equal(r.category, "private_transport");
  const gym = parse("gym 25 dollars");
  assert.equal(gym.name, "Gym");
  assert.equal(gym.category, "health");
});

test("uber eats is eating out, an uber ride is private transport", () => {
  assert.equal(parse("uber eats 23").category, "eating_out");
  assert.equal(parse("uber to the airport 45 dollars").category, "private_transport");
});

test("a category said by name wins and isn't in the name", () => {
  const r = parse("bunnings 35 dollars category groceries");
  assert.equal(r.category, "groceries");
  assert.equal(r.name, "Bunnings");
});

test("only a category said: it becomes the name", () => {
  const r = parse("groceries 45 dollars");
  assert.equal(r.name, "Groceries");
  assert.equal(r.category, "groceries");
});

test("gas with nothing else: ask fuel or the gas bill", () => {
  const r = parse("gas 60 dollars", { history: [] });
  assert.equal(r.category, null);
  assert.deepEqual(r.categoryChoices.slice(0, 2), ["private_transport", "utilities"]);
  assert.equal(parse("gas bill 120 dollars").category, "utilities");
});

test("nothing to go on: offer what you usually log", () => {
  const r = parse("thing from the market 18 dollars");
  assert.equal(r.category, null);
  assert.equal(r.categoryChoices.length, 3);
  assert.equal(r.categoryChoices[0], "eating_out"); // what you log most (Uber Eats + Kebab)
});

test("at a servo, snacks aren't fuel", () => {
  assert.equal(parse("7-eleven milk 3 dollars").category, "groceries");
});

test("the other day is not the Other category", () => {
  const r = parse("haircut 30 dollars the other day");
  assert.equal(r.category, "personal_care");
});

test("names fit the 20 character limit", () => {
  const r = parse("new bedside table lamp from the market stall 40 dollars");
  assert.ok(r.name!.length <= 20, r.name!);
  assert.ok(r.name!.length >= 3);
});

test("everything at once", () => {
  const r = parse("Woolies groceries eighty five dollars yesterday, split with Priya and Liam");
  assert.equal(r.amount, 85);
  assert.equal(r.category, "groceries");
  assert.equal(r.date, "2026-12-19");
  assert.deepEqual(r.split, ["me", "priya", "liam"]);
  assert.equal(r.name, "Woolworths groceries");
});

test("shop names with an apostrophe aren't doubled", () => {
  assert.equal(parse("Hungry Jacks 14.80").name, "Hungry Jack's");
  assert.equal(parse("Dan Murphys 38 dollars").name, "Dan Murphy's");
  assert.equal(parse("Took an uber home, 32 dollars").name, "Uber home");
});

test("a category said after the shop stays in the name, unless said as the category", () => {
  assert.equal(parse("coles groceries 45 dollars").name, "Coles groceries");
  assert.equal(parse("bunnings 35 dollars category groceries").name, "Bunnings");
  assert.equal(parse("kmart 20 dollars as shopping").name, "Kmart");
  assert.equal(parse("7-eleven gas $20 private transport").name, "7-Eleven gas");
});

test("words written with a capital keep it in the name", () => {
  assert.equal(parseSpokenCost("Dinner at the Thai place forty two fifty", ctx).name, "Dinner Thai place");
  assert.equal(parseSpokenCost("dinner at the thai place 42", ctx).name, "Dinner thai place");
  assert.equal(parseSpokenCost("Pizza 30 split with Priya", ctx).name, "Pizza");
});
