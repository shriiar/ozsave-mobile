import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { joinPictures, similarity } from "../../src/modules/receipt/combine";

const TOP = ["COLES", "ABN 45 004 189 708", "Milk 2L   3.10", "Bread   4.50", "Eggs 12pk   6.20", "Butter   4.20"];
const BOTTOM = ["Eggs 12pk   6.20", "Butter   4.20", "Cheese   7.50", "TOTAL   25.50", "VISA   25.50"];

describe("joinPictures", () => {
  test("overlapping rows are kept once", () => {
    assert.deepEqual(joinPictures(TOP, BOTTOM), ["COLES", "ABN 45 004 189 708", "Milk 2L   3.10", "Bread   4.50", "Eggs 12pk   6.20", "Butter   4.20", "Cheese   7.50", "TOTAL   25.50", "VISA   25.50"]);
  });
  test("taken bottom half first: still in order", () => {
    assert.deepEqual(joinPictures(BOTTOM, TOP), joinPictures(TOP, BOTTOM));
  });
  test("small OCR differences in the overlap still count as the same row", () => {
    const bottom = ["Eggs l2pk   6.2O", "Butter   4.20", "Cheese   7.50", "TOTAL   25.50"];
    assert.equal(joinPictures(TOP, bottom).filter((l) => /Eggs/.test(l)).length, 1);
  });
  test("one row half visible at the cut", () => {
    const bottom = ["Eggs 12pk   6.20", "Butter   4.2", "Cheese   7.50", "Ham   5.00", "TOTAL   30.50"];
    const joined = joinPictures([...TOP, "Ham   5.00"].slice(0, -1).concat(["Eggs 12pk   6.20", "Butter   4.20", "Cheese   7.50"]), bottom);
    assert.equal(joined.filter((l) => /Cheese/.test(l)).length, 1);
  });
  test("no overlap: one after the other", () => {
    assert.deepEqual(joinPictures(["A thing   1.00"], ["Another   2.00"]), ["A thing   1.00", "Another   2.00"]);
  });
  test("two identical items in a row are not mistaken for overlap when the pictures don't overlap", () => {
    const top = ["COLES", "Milk 2L   3.10"];
    const bottom = ["Bread   4.50", "TOTAL   7.60"];
    assert.equal(joinPictures(top, bottom).length, 4);
  });
  test("similarity", () => {
    assert.equal(similarity("Milk 2L   3.10", "MILK 2L 3.10"), 1);
    assert.ok(similarity("Milk 2L 3.10", "Bread 4.50") < 0.5);
  });
});
