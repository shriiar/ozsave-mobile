// Nobody is added to a cost unless the sentence names them. Apple's on-device model adds housemates to nearly
// every sentence ("gas $8.99 yesterday" -> paid by Xawad, shared by the house), so its word alone counts for
// nothing. `npm run test:voice`
import { test } from "node:test";
import assert from "node:assert/strict";
import { isThing } from "../../src/modules/voice/everyday";
import { mergeReading, type AiReading } from "../../src/modules/voice/merge";
import { readName } from "../../src/modules/voice/names";
import { parseSpokenCost, type SpokenContext } from "../../src/modules/voice/parseSpokenCost";

const house = (...names: string[]): SpokenContext => ({
  today: new Date(2026, 11, 21, 10, 30),
  meId: "me",
  members: [{ id: "me", name: "Sajid Shahriar" }, ...names.map((n) => ({ id: n, name: n }))],
  history: [],
});
const ctx = house("Xawad13", "Nirob", "Anfal");
/** A model that always claims everyone, and a payer */
const liar = (c: SpokenContext, payer = c.members[1].name): AiReading => ({
  name: "",
  amount: 0,
  category: "unsure",
  paidBy: payer,
  sharedWith: [...c.members.slice(1).map((m) => m.name), "me"],
  everyone: true,
});
const read = (s: string, c = ctx, ai: AiReading = liar(c)) => mergeReading(parseSpokenCost(s, c), ai, s, c);
const nobody = (s: string, c = ctx, ai: AiReading = liar(c)) => {
  const r = read(s, c, ai);
  assert.deepEqual([r.split, r.paidBy, r.nameGuesses], [null, null, []], `${s} (${c.members.slice(1).map((m) => m.name)})`);
};

/** What the model really answered on 2026-12-21: [sentence, paidBy, sharedWith, everyone]. Nobody is named in any. */
const REAL: [string, string, string[], boolean][] = [
  ["Gas $8.99 yesterday", "Xawad13", ["Xawad13", "Nirob", "Anfal", "me"], true],
  ["Petrol 45 dollars", "me", ["Xawad13", "Nirob", "Anfal", "me"], true],
  ["Coles groceries 62 dollars", "me", ["Xawad13", "Nirob", "Anfal", "me"], true],
  ["Coffee 5 dollars", "me", ["Xawad13", "Nirob", "Anfal", "me"], true],
  ["Eggs 7 dollars today", "me", ["Xawad13", "Nirob", "Anfal", "me"], true],
  ["Uber 18 dollars last night", "Xawad13", ["Xawad13", "Nirob", "Anfal"], false],
  ["Private transport 20 dollars", "me", ["Xawad13", "Nirob", "Anfal", "me"], true],
  ["I bought lunch for 15 dollars", "me", ["Xawad13", "Nirob", "Anfal"], true],
  ["Dinner 32 dollars on Friday", "Xawad13", ["Xawad13", "Nirob", "Anfal", "me"], false],
  ["Netflix 17 dollars", "me", ["Xawad13", "Nirob", "Anfal", "me"], true],
  ["Paid 50 dollars for petrol", "me", ["Xawad13", "Nirob", "Anfal", "me"], true],
  ["Woolworths 80 dollars yesterday", "me", ["Xawad13", "Nirob", "Anfal", "me"], true],
  ["Haircut 35 dollars", "me", ["Xawad13", "Nirob", "Anfal", "me"], true],
  ["Electricity bill 120 dollars", "Xawad13", ["Xawad13", "Nirob", "Anfal", "me"], false],
  ["Whole milk 4 dollars", "me", ["Xawad13", "Nirob", "Anfal", "me"], true],
  ["Chemist Warehouse 22 dollars", "me", ["Xawad13", "Nirob", "Anfal", "me"], true],
  ["Bread and eggs 11 dollars", "Xawad13", ["Xawad13", "Nirob", "Anfal"], false],
  ["House cleaning 60 dollars", "me", ["Xawad13", "Nirob", "Anfal", "me"], true],
  ["I got a burger for 13 dollars", "me", ["Xawad13", "Nirob", "Anfal", "me"], true],
  ["Bus card top up 20 dollars", "me", ["Xawad13", "Nirob", "Anfal", "me"], true],
  ["Nuts and dip 9 dollars", "Xawad13", ["Xawad13", "Nirob", "Anfal", "me"], false],
  ["Shoes 120 dollars by card", "Xawad13", ["Xawad13", "Nirob", "Anfal", "me"], false],
  ["Parking 12 dollars this morning", "me", ["Xawad13", "Nirob", "Anfal"], true],
  ["Lip balm 6 dollars", "me", ["Xawad13", "Nirob", "Anfal", "me"], true],
  ["Pharmacy 18 dollars on my card", "me", ["Xawad13", "Nirob", "Anfal", "me"], true],
  ["Pizza 22 dollars with extra cheese", "Xawad13", ["Xawad13", "Nirob", "Anfal", "me"], false],
  ["Phone bill 39 dollars", "me", ["Xawad13", "Nirob", "Anfal", "me"], true],
  ["Wood for the fire 25 dollars", "Xawad13", ["Xawad13", "Nirob", "Anfal"], false],
  ["Aldi 41 dollars last Saturday", "Xawad13", ["Xawad13", "Nirob", "Anfal"], false],
  ["All the groceries 95 dollars", "Xawad13", ["Xawad13", "Nirob", "Anfal", "me"], true],
];

test("the model's real answers: none of its made-up people get through", () => {
  for (const [s, paidBy, sharedWith, everyone] of REAL) nobody(s, ctx, { paidBy, sharedWith, everyone });
});

test("things that sound like a name aren't people, whoever lives there", () => {
  const things = ["gas", "eggs", "petrol", "private transport", "coles groceries", "netflix", "lime and salt", "pear juice", "marker", "nuts and dip", "dog food", "rent", "kmart shoes", "dates"];
  const names = ["Xawad", "Zawad", "Priya", "Liam", "Anfal", "Nirob", "Mark", "Omar", "Kate", "Dee", "Sam", "Nina", "Cole", "Gus", "Ella"];
  for (const n of names)
    for (const t of things)
      for (const s of [`${t} 8.99 yesterday`, `20 dollars for ${t}`, `I bought ${t} for 12 dollars by card`, `paid 30 dollars for ${t} last night`]) nobody(s, house(n, "Beatrix"));
});

test("Xawad is found however it's spelled, when he's named", () => {
  for (const s of ["gas 8.99 yesterday split with Xawad", "gas 8.99 split with Zawad", "gas 8.99 shared with zawad", "gas 8.99 split between me and Zawad"])
    assert.deepEqual(read(s).split, ["me", "Xawad13"], s);
  assert.equal(read("Zawad paid 20 dollars for gas").paidBy, "Xawad13");
  assert.equal(read("gas 20 dollars paid by Xawad").paidBy, "Xawad13");
  assert.equal(readName("gas", ctx.members.slice(1)).id, null);
});

test("without the model, the rules don't take a thing for a person either", () => {
  for (const s of ["20 dollars for gas", "20 dollars for petrol", "pizza with lime 12 dollars", "shoes 50 paid by card"]) {
    const r = parseSpokenCost(s, house("Xawad13", "Priya", "Liam"));
    assert.deepEqual([r.split, r.paidBy, r.nameGuesses], [null, null, []], s);
  }
});

test("a housemate whose name is a word: only where a person goes", () => {
  const c = house("Rose", "Bill");
  nobody("phone bill 39 dollars", c);
  nobody("rose candle 12 dollars", c, liar(c, "Rose"));
  assert.deepEqual(read("lunch 20 dollars split with Bill", c).split, ["me", "Bill"]);
  assert.equal(read("lunch 20 dollars paid by Rose", c).paidBy, "Rose");
});

test("a misheard name still counts where a person goes", () => {
  assert.deepEqual(read("netflix 17 dollars split with Nuro").split, ["me", "Nirob"]);
  const r = read("milk 8 dollars for Nuro", ctx, { sharedWith: ["Nirob"] });
  assert.ok(r.split?.includes("Nirob") || r.nameGuesses[0]?.options[0] === "Nirob");
});

test("a name heard as a thing is asked about after 'split with' or 'paid by', never dropped or guessed", () => {
  const c = house("Ben", "Xawad13");
  const r = read("lunch 20 dollars split with bin", c, { sharedWith: ["Ben"] });
  assert.equal(r.nameGuesses[0]?.options[0], "Ben");
  assert.ok(!r.split?.includes("Ben"));
  nobody("shoes 50 dollars paid by card", c);
  nobody("shoes 50 dollars paid by cash", house("Cass", "Carl"));
});

test("me and Anfal: both of us", () => {
  assert.deepEqual(read("me and Anfal had lunch 40 dollars", ctx, { paidBy: "me", sharedWith: ["Anfal"] }).split, ["me", "Anfal"]);
});

test("the whole house only when it's said", () => {
  nobody("whole milk 4 dollars");
  nobody("house cleaning 60 dollars");
  nobody("all the groceries 95 dollars");
  for (const s of ["uber 25 shared with everyone", "groceries 60 for the house", "rent 500 split with all of us", "toilet paper 12 everyone shares it"])
    assert.equal(read(s).split?.length, 4, s);
});

test("names aren't things", () => {
  for (const n of ["xawad", "zawad", "nirob", "nuro", "anfal", "andalib", "priya", "liam", "leam"]) assert.equal(isThing(n), false, n);
});
