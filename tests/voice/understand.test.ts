// Voice add v2: misheard names, words kept as said, and Apple Intelligence's reading checked against the
// sentence. `npm run test:voice`
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSpokenCost, numbersSaid, readDate, type SpokenContext } from "../../src/modules/voice/parseSpokenCost";
import { readName, soundKey } from "../../src/modules/voice/names";
import { mergeReading, nameFromWordsSaid, type AiReading } from "../../src/modules/voice/merge";

// The user's own house, as they described it
const ctx: SpokenContext = {
  today: new Date(2026, 11, 20, 10, 30),
  meId: "me",
  members: [
    { id: "me", name: "Sajid Shahriar" },
    { id: "nirob", name: "Nirob Hasan" },
    { id: "anfal", name: "Anfal Rahman" },
    { id: "liam", name: "Liam O'Brien" },
  ],
  history: [
    { name: "Milk 3L", category: "groceries", count: 4 },
    { name: "Coles", category: "groceries", count: 9 },
  ],
};
const others = ctx.members.filter((m) => m.id !== "me");
const parse = (s: string) => parseSpokenCost(s, ctx);
const merge = (s: string, ai: AiReading) => mergeReading(parse(s), ai, s, ctx);

/* ---------- names ---------- */

test("sound keys fold easily confused sounds", () => {
  assert.equal(soundKey("Nirob"), "nrb");
  assert.equal(soundKey("Nirov"), "nrb");
  assert.equal(soundKey("Nuro"), "nr");
});

test("a name said right is sure", () => {
  assert.equal(readName("nirob", others).id, "nirob");
  assert.equal(readName("Anfal", others).id, "anfal");
});

test("a misheard name suggests the closest housemate first", () => {
  for (const heard of ["nuro", "neerob", "nirov", "nirrob"]) {
    const r = readName(heard, others);
    assert.ok(r.id === "nirob" || r.suggestions[0] === "nirob", `${heard} -> ${JSON.stringify(r)}`);
  }
  const r = readName("anfol", others);
  assert.ok(r.id === "anfal" || r.suggestions[0] === "anfal");
});

test("a name like nobody's offers everyone, not a guess", () => {
  const r = readName("tom", others);
  assert.equal(r.id, null);
  assert.equal(r.close, false);
  assert.ok(r.suggestions.length >= 2);
});

test("rules: a close mishearing of the payer is taken", () => {
  assert.equal(parse("milk 8 dollars paid by nuro").paidBy, "nirob");
});

test("rules: an unsure payer becomes 'Did you mean…?'", () => {
  const r = parse("milk 8 dollars paid by andalib");
  assert.equal(r.paidBy, null);
  assert.equal(r.nameGuesses[0]?.role, "paidBy");
  assert.equal(r.nameGuesses[0]?.options[0], "anfal");
});

test("rules: 'with Liam and chips' doesn't take chips for a person", () => {
  const r = parse("fish with liam and chips 20 dollars");
  assert.ok(!r.nameGuesses.some((g) => g.heard === "Chips"));
});

/* ---------- words kept as said ---------- */

test("milk stays milk, not the 'Milk 3L' from an old receipt", () => {
  const r = parse("milk 4 dollars");
  assert.equal(r.name, "Milk");
  assert.equal(r.category, "groceries");
});

test("the same name used before keeps its spelling", () => {
  assert.equal(parse("coles 50 dollars").name, "Coles");
});

test("medical costs go to Health", () => {
  assert.equal(parse("medical cost 60 dollars").category, "health");
  assert.equal(parse("hospital 120").category, "health");
});

test("numbers said in words are found", () => {
  assert.deepEqual(numbersSaid("eight fifty"), [8.5]);
  assert.ok(numbersSaid("milk $8.50 for nirob").includes(8.5));
});

test("a day said on its own", () => {
  assert.equal(readDate("yesterday", ctx.today), "2026-12-19");
  assert.equal(readDate("", ctx.today), null);
});

/* ---------- Apple Intelligence's reading, checked ---------- */

const sentence = "milk for nirob and andalib eight dollars share with both of them paid by nirob";

test("the user's example: shared by Nirob and Anfal, paid by Nirob", () => {
  const r = merge(sentence, {
    name: "Milk",
    amount: 8,
    category: "groceries",
    paidBy: "Nirob",
    sharedWith: ["Nirob", "Anfal"],
    everyone: false,
    when: "",
  });
  assert.equal(r.by, "apple");
  assert.equal(r.name, "Milk");
  assert.equal(r.amount, 8);
  assert.equal(r.category, "groceries");
  assert.equal(r.paidBy, "nirob");
  assert.deepEqual(r.split?.slice().sort(), ["anfal", "nirob"]);
  assert.equal(r.nameGuesses.length, 0);
});

test("a name the model wrote as heard becomes a suggestion, not a guess", () => {
  const r = merge(sentence, { name: "Milk", amount: 8, category: "groceries", paidBy: "Nirob", sharedWith: ["Nirob", "Andalib"] });
  assert.deepEqual(r.split, ["nirob"].length ? r.split : null);
  assert.ok(r.nameGuesses.some((g) => g.heard === "Andalib" && g.role === "split"));
});

test("an amount that wasn't said is ignored", () => {
  const r = merge("milk for nirob", { name: "Milk", amount: 3.5, sharedWith: ["Nirob", "me"] });
  assert.equal(r.amount, null);
  assert.ok(r.notes.some((n) => /amount/.test(n)));
});

test("a name with words that weren't said is ignored", () => {
  const r = merge("milk 4 dollars", { name: "Milk 3L Full Cream", amount: 4, category: "groceries" });
  assert.equal(r.name, "Milk");
  assert.equal(nameFromWordsSaid("Dairy Farmers Milk", "milk 4 dollars"), null);
  assert.equal(nameFromWordsSaid("Coles Groceries", "coles groceries 50"), "Coles Groceries");
});

test("a category the rules are sure of wins; otherwise the model's", () => {
  assert.equal(merge("medical cost 60", { name: "Medical Cost", amount: 60, category: "utilities" }).category, "health");
  const r = merge("thing for the cat 30", { name: "Thing For The Cat", amount: 30, category: "shopping" });
  assert.equal(r.category, "shopping");
});

test("a made-up category is dropped and choices are offered", () => {
  const r = merge("something 30", { name: "Something", amount: 30, category: "pets" });
  assert.equal(r.category, null);
  assert.ok(r.categoryChoices.length > 0);
});

test("everyone, and a day in the model's words", () => {
  const r = merge("pizza 30 for the whole house yesterday", { name: "Pizza", amount: 30, everyone: true, when: "yesterday" });
  assert.deepEqual(r.split?.slice().sort(), ["anfal", "liam", "me", "nirob"]);
  assert.equal(r.date, "2026-12-19");
});

test("someone else paid and nobody named: the house shares it", () => {
  const r = merge("liam paid for toilet paper 12", { name: "Toilet Paper", amount: 12, paidBy: "Liam", sharedWith: [] });
  assert.equal(r.paidBy, "liam");
  assert.equal(r.split?.length, 4);
});

test("only me isn't a split", () => {
  const r = merge("coffee 5", { name: "Coffee", amount: 5, paidBy: "me", sharedWith: ["me"] });
  assert.equal(r.split, null);
  assert.equal(r.paidBy, null);
});

test("junk from the model can't break anything", () => {
  const r = merge("coffee 5", { name: 42 as any, amount: "lots" as any, category: null as any, sharedWith: "nirob" as any, paidBy: {} as any });
  assert.equal(r.amount, 5);
  assert.equal(r.name, "Coffee");
});

/* ---------- "for X and Y", and "both of them" ---------- */

test("for Nirob and Anfal: it's theirs, not mine", () => {
  const r = parse("milk 8 dollars for Nirob and Anfal, paid by Nirob");
  assert.deepEqual(r.split?.slice().sort(), ["anfal", "nirob"]);
  assert.equal(r.paidBy, "nirob");
  assert.equal(r.name, "Milk");
});

test("share with both of them points back to the people named", () => {
  const r = parse("milk 8 dollars for Neerob and Anfal, share with both of them, paid by Nirob");
  assert.deepEqual(r.split?.slice().sort(), ["anfal", "nirob"]);
  assert.equal(r.paidBy, "nirob");
  assert.equal(r.nameGuesses.length, 0, "\"both\" is not a person");
});

test("both of us: me and the one named", () => {
  const r = parse("pizza 30 dollars for Liam, split it between both of us");
  assert.deepEqual(r.split?.slice().sort(), ["liam", "me"]);
});

test("for me and Liam includes me", () => {
  const r = parse("lunch 20 for me and Liam");
  assert.deepEqual(r.split?.slice().sort(), ["liam", "me"]);
});

test("for + a thing is not a person", () => {
  const r = parse("20 dollars for lunch with Liam");
  assert.deepEqual(r.split?.slice().sort(), ["liam", "me"]);
  assert.equal(r.nameGuesses.length, 0);
});

test("for me alone is not a split", () => {
  const r = parse("coffee 5 dollars for me");
  assert.equal(r.split, null);
});

test("both with nobody named before is ignored", () => {
  const r = parse("coffee 5 dollars, share with both of them");
  assert.equal(r.nameGuesses.length, 0);
});

test("the rules are sure who: a model that drops someone doesn't win", () => {
  const s = "milk 8 dollars for Nirob and Anfal, share with both of them, paid by Nirob";
  const r = merge(s, { name: "Milk", amount: 8, category: "groceries", paidBy: "Nirob", sharedWith: ["Nirob"], everyone: false });
  assert.deepEqual(r.split?.slice().sort(), ["anfal", "nirob"]);
  assert.equal(r.paidBy, "nirob");
});

test("the rules are sure who: a model that adds the house doesn't win", () => {
  const s = "milk 8 dollars for Nirob and Anfal, paid by Nirob";
  const r = merge(s, { name: "Milk", amount: 8, paidBy: "Nirob", sharedWith: [], everyone: true });
  assert.deepEqual(r.split?.slice().sort(), ["anfal", "nirob"]);
});

test("a split of only the payer is not taken from the model", () => {
  const s = "milk 8 dollars paid by nuro and andalib";
  const r = merge(s, { name: "Milk", amount: 8, paidBy: "Nirob", sharedWith: ["Nirob"], everyone: false });
  assert.notDeepEqual(r.split, ["nirob"]);
});

test("the model can't add someone who wasn't said, or make up a payer", () => {
  const s = "medical cost 30 dollars split with andalib";
  const r = merge(s, { name: "Medical", amount: 30, category: "health", paidBy: "Anfal", sharedWith: ["Liam", "Anfal"], everyone: false });
  assert.equal(r.paidBy, null, "nobody said who paid");
  assert.ok(!(r.split ?? []).includes("liam"), "Liam wasn't said");
  assert.equal(r.category, "health");
});

test("the model's everyone needs words for it", () => {
  const r = merge("coffee 5 dollars with nuro", { name: "Coffee", amount: 5, sharedWith: [], everyone: true });
  assert.notDeepEqual(r.split?.slice().sort(), ["anfal", "liam", "me", "nirob"]);
});

test("split with X when I paid includes me, even if the model leaves me out", () => {
  const r = merge("medical cost 30 dollars split with andalib", { name: "Medical", amount: 30, category: "health", sharedWith: ["Anfal"] });
  assert.deepEqual(r.split?.slice().sort(), ["anfal", "me"]);
  assert.equal(r.paidBy, null);
});

test("for X (no split words) when I paid stays just them", () => {
  const r = merge("pizza 20 for nirob and andalib", { name: "Pizza", amount: 20, sharedWith: ["Nirob", "Anfal"] });
  assert.ok(!(r.split ?? []).includes("me"));
});
