// Teaching voice a word on purpose. `npm run test:voice`
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyLearned, forgetWord, keepTaught, knownWords, learnedWords, remember } from "../../src/modules/voice/learned";
import { isEveryday, readTake, teachLines } from "../../src/modules/voice/teach";

const [withW, byW, wPaid] = teachLines("person");
const [bought, , wWas] = teachLines("thing");

test("heard right, whatever the capitals and full stop", () => {
  assert.deepEqual(readTake("Nirob", withW, "Split the milk with nirob."), { result: "right" });
  assert.deepEqual(readTake("Nirob", wPaid, "Nirob paid for dinner"), { result: "right" });
  for (const kind of ["person", "thing"] as const)
    for (const l of teachLines(kind)) assert.equal(readTake("Anfal", l, `${l.before}Anfal${l.after}`).result, "right");
});

test("the wrong words in its place are found, at the end or the start", () => {
  assert.deepEqual(readTake("Nirob", withW, "Split the milk with Nuro."), { result: "wrong", heard: "nuro" });
  assert.deepEqual(readTake("Nirob", byW, "Lunch was paid buy near rob"), { result: "wrong", heard: "near rob" });
  assert.deepEqual(readTake("Anfal", wPaid, "Um, and fall paid for dinner."), { result: "wrong", heard: "and fall" });
  assert.deepEqual(readTake("Coles", bought, "I bought Kohls"), { result: "wrong", heard: "kohls" });
  assert.deepEqual(readTake("Kmart", wWas, "K mart was expensive"), { result: "wrong", heard: "k mart" });
});

test("the rest of the sentence misheard doesn't matter", () => {
  assert.deepEqual(readTake("Nirob", withW, "Split the mill with Nuro"), { result: "wrong", heard: "nuro" });
});

test("everyday words and other names are never swapped", () => {
  assert.deepEqual(readTake("Sam", withW, "Split the milk with some"), { result: "everyday", heard: "some" });
  assert.deepEqual(readTake("Leah", withW, "Split the milk with Liam", ["Liam", "Priya"]), { result: "everyday", heard: "liam" });
  assert.equal(readTake("Liam", withW, "Split the milk with Liam", ["Liam"]).result, "right");
});

test("nothing usable is asked again", () => {
  for (const t of ["", "hello", "Split the milk with", "Split the milk with 8", "Split the milk with my very good old friend", "Split the milk with bananas"])
    assert.equal(readTake("Nirob", withW, t).result, "unclear", t);
});

test("a taught word is put right and listened out for", () => {
  const list = keepTaught([], "Nirob", ["nuro", "near rob", "nuro"], 1);
  assert.equal(applyLearned("milk for Nuro, paid by near rob", list), "milk for Nirob, paid by Nirob");
  assert.deepEqual(learnedWords(list), ["Nirob"]);
  assert.deepEqual(knownWords(list), [{ word: "Nirob", heard: ["nuro", "near rob"] }]);
});

test("a word heard right every time is still kept", () => {
  const list = keepTaught([], "Nirob", [], 1);
  assert.deepEqual(learnedWords(list), ["Nirob"]);
  assert.deepEqual(knownWords(list), [{ word: "Nirob", heard: [] }]);
});

test("teaching it again adds to it; a wrong version moves to the word taught last", () => {
  let list = keepTaught([], "Nirob", ["nuro"], 1);
  list = keepTaught(list, "Nirob", ["nero"], 2);
  assert.deepEqual(knownWords(list)[0].heard.sort(), ["nero", "nuro"]);
  list = keepTaught(list, "Nero", ["nuro"], 3);
  assert.equal(applyLearned("paid by nuro", list), "paid by Nero");
});

test("forgetting one word leaves the others", () => {
  let list = keepTaught([], "Nirob", ["nuro"], 1);
  list = remember(list, [{ heard: "kohls", meant: "Coles" }], 2);
  list = forgetWord(list, "nirob");
  assert.deepEqual(knownWords(list), [{ word: "Coles", heard: ["kohls"] }]);
  assert.equal(applyLearned("nuro at kohls", list), "nuro at Coles");
});

test("everyday words are spotted, names and shops aren't", () => {
  for (const w of ["some", "coffee", "for dinner", "a"]) assert.equal(isEveryday(w), true, w);
  for (const w of ["nuro", "kohls", "and fall", "near rob", "lee um"]) assert.equal(isEveryday(w), false, w);
});
