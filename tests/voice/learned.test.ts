// Voice learning from corrections. `npm run test:voice`
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyLearned, diffPairs, learnedWords, remember, soundsAlike, MAX_LEARNED, type Learned } from "../../src/modules/voice/learned";

test("a misheard name fixed by typing is learned", () => {
  assert.deepEqual(diffPairs("milk 8 dollars paid by nuro", "milk 8 dollars paid by Nirob"), [{ heard: "nuro", meant: "Nirob" }]);
});

test("a name heard as two words is learned as one fix", () => {
  assert.deepEqual(diffPairs("milk for nirob and and a leap", "milk for nirob and Anfal"), [{ heard: "and a leap", meant: "Anfal" }]);
});

test("a shop spelled wrong is learned", () => {
  assert.deepEqual(diffPairs("Kohls groceries 40 dollars", "Coles groceries 40 dollars"), [{ heard: "kohls", meant: "Coles" }]);
});

test("changing your mind isn't a mishearing", () => {
  assert.deepEqual(diffPairs("lunch 20 dollars", "dinner 20 dollars"), []);
  assert.deepEqual(diffPairs("milk 5 dollars", "bread 5 dollars"), []);
});

test("numbers are never learned", () => {
  assert.deepEqual(diffPairs("milk 18 dollars", "milk 8 dollars"), []);
  assert.deepEqual(diffPairs("milk eighteen dollars", "milk 8 dollars"), []);
});

test("added or removed words aren't fixes", () => {
  assert.deepEqual(diffPairs("milk 8 dollars", "milk 8 dollars split with Liam"), []);
  assert.deepEqual(diffPairs("um milk 8 dollars", "milk 8 dollars"), []);
});

test("a rewrite isn't learned", () => {
  assert.deepEqual(diffPairs("this is all wrong words", "uber twenty bucks to the city"), []);
});

test("only capitals changed: nothing to learn", () => {
  assert.deepEqual(diffPairs("paid by nirob", "paid by Nirob"), []);
});

test("punctuation doesn't get in the way", () => {
  assert.deepEqual(diffPairs("milk, paid by nuro.", "milk, paid by Nirob."), [{ heard: "nuro", meant: "Nirob" }]);
});

test("sounds alike", () => {
  assert.ok(soundsAlike("nuro", "Nirob") >= 0.65);
  assert.ok(soundsAlike("kohls", "Coles") >= 0.65);
  assert.ok(soundsAlike("lunch", "dinner") < 0.65);
});

test("remember counts repeats and keeps the latest meaning", () => {
  let list: Learned[] = [];
  list = remember(list, [{ heard: "nuro", meant: "Nirob" }], 1);
  list = remember(list, [{ heard: "Nuro", meant: "Nirob" }], 2);
  assert.equal(list.length, 1);
  assert.equal(list[0].count, 2);
  list = remember(list, [{ heard: "nuro", meant: "Nero" }], 3);
  assert.equal(list.length, 1);
  assert.equal(list[0].meant, "Nero");
  assert.equal(list[0].count, 1);
});

test("undoing a fix forgets it", () => {
  let list = remember([], [{ heard: "nuro", meant: "Nirob" }], 1);
  list = remember(list, [{ heard: "nirob", meant: "Nuro" }], 2);
  assert.equal(list.length, 0);
});

test("the oldest fixes go when there are too many", () => {
  let list: Learned[] = [];
  for (let i = 0; i < MAX_LEARNED + 10; i++) list = remember(list, [{ heard: `word${String.fromCharCode(97 + (i % 26))}${i}`, meant: `Word${i}` }], i);
  assert.equal(list.length, MAX_LEARNED);
  assert.ok(list.every((l) => l.at >= 10));
});

test("apply puts back what was meant, whole words only", () => {
  const list = remember([], [
    { heard: "nuro", meant: "Nirob" },
    { heard: "and a leap", meant: "Anfal" },
  ]);
  assert.equal(applyLearned("milk for nuro and and a leap, paid by Nuro.", list), "milk for Nirob and Anfal, paid by Nirob.");
  assert.equal(applyLearned("neurology bill", list), "neurology bill");
});

test("apply does nothing without anything learned", () => {
  assert.equal(applyLearned("milk 8 dollars", []), "milk 8 dollars");
});

test("learned words: most used first, no repeats", () => {
  let list = remember([], [{ heard: "nuro", meant: "Nirob" }], 1);
  list = remember(list, [{ heard: "kohls", meant: "Coles" }], 2);
  list = remember(list, [{ heard: "nuro", meant: "Nirob" }], 3);
  list = remember(list, [{ heard: "neerob", meant: "Nirob" }], 4);
  assert.deepEqual(learnedWords(list), ["Nirob", "Coles"]);
});
