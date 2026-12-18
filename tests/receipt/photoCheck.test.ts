// Each photo tip on its own, from the measurements alone.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { LIMITS, looksLikeReceipt, photoTips, ReadOutcome } from "../../src/modules/receipt/photoCheck";
import { PhotoQuality } from "../../src/modules/receipt/types";

const RECEIPT = ["WOOLWORTHS", "Milk 2L   3.10", "Bread   4.50", "TOTAL   7.60", "EFTPOS   7.60"];
const good: PhotoQuality = {
  textCount: 20, textHeight: 0.02, textHeightPx: 80, regionBrightness: 0.85, brightness: 0.6, sharpness: 0.5,
  inkContrast: 0.75, clippedShare: 0, documentArea: 0.45, documentAspect: 1.9, documentSkew: 0.01, tiltDegrees: 0,
  angleSpread: 0, lowConfidenceShare: 0, textTop: 0.9, textBottom: 0.1, documentTouches: {},
};
const matches: ReadOutcome = { lines: RECEIPT, itemCount: 2, check: { status: "matches", counted: 7.6, difference: 0 }, store: "Woolworths" };
const short: ReadOutcome = { ...matches, check: { status: "short", counted: 3.1, difference: 4.5 } };
const tips = (q: Partial<PhotoQuality>, read = short) => photoTips({ ...good, ...q }, read).map((t) => t.problem);

describe("photoTips", () => {
  test("a good photo: no tips", () => assert.deepEqual(photoTips(good, matches), []));
  test("too dark", () => assert.deepEqual(tips({ regionBrightness: LIMITS.dark - 0.01 }), ["tooDark"]));
  test("just bright enough", () => assert.deepEqual(tips({ regionBrightness: LIMITS.dark + 0.01 }), []));
  test("blurry", () => assert.deepEqual(tips({ sharpness: 0.18 }), ["blurry"]));
  test("a little soft but readable is fine", () => assert.deepEqual(tips({ sharpness: 0.36 }), []));
  test("too far: the receipt fills little of the photo", () => assert.deepEqual(tips({ documentArea: 0.03 }), ["tooFar"]));
  test("too far without an outline: tiny text", () => assert.deepEqual(tips({ documentArea: undefined, textHeight: 0.006 }), ["tooFar"]));
  test("very long receipt: two pictures, not 'closer'", () => {
    const t = photoTips({ ...good, documentAspect: 4.8, documentArea: 0.25, textHeight: 0.01 }, short);
    assert.equal(t[0].problem, "tooLong");
    assert.equal(t[0].secondPhoto, true);
  });
  test("many rows of tiny text is long too", () => {
    const lines = Array.from({ length: 60 }, (_, i) => `Item ${i}   1.00`);
    assert.deepEqual(tips({ textHeight: 0.009, documentAspect: 2 }, { ...short, lines }), ["tooLong"]);
  });
  test("cut off at the bottom, only when it didn't add up", () => {
    assert.deepEqual(tips({ documentTouches: { bottom: true } }), ["cutOff"]);
    assert.deepEqual(tips({ documentTouches: { bottom: true } }, matches), []);
  });
  test("text running off the edge counts as cut off", () => assert.deepEqual(tips({ textBottom: 0.005 }), ["cutOff"]));
  test("angled: tilted text", () => assert.deepEqual(tips({ tiltDegrees: 15 }), ["angled"]));
  test("angled: keystoned outline and some tilt", () => assert.deepEqual(tips({ documentSkew: 0.3, tiltDegrees: 8 }), ["angled"]));
  test("torn or folded: a skewed outline with straight text, and it didn't add up", () =>
    assert.deepEqual(tips({ documentSkew: 0.6, tiltDegrees: 0 }), ["torn"]));
  test("glare", () => assert.deepEqual(tips({ clippedShare: 0.2 }), ["glare"]));
  test("faded print", () => assert.deepEqual(tips({ inkContrast: 0.14 }), ["faded"]));
  test("a dark photo isn't also called faded", () => assert.deepEqual(tips({ regionBrightness: 0.1, inkContrast: 0.09 }), ["tooDark"]));
  test("crumpled: bent lines", () => assert.deepEqual(tips({ angleSpread: 2.5 }), ["crumpled"]));
  test("crumpled: slightly bent lines and some unsure words, when it didn't add up", () => {
    assert.deepEqual(tips({ angleSpread: 0.53, lowConfidenceShare: 0.02 }), ["crumpled"]);
    assert.deepEqual(tips({ angleSpread: 0.53, lowConfidenceShare: 0.02 }, matches), []);
  });
  test("no writing", () => {
    const t = photoTips(good, { ...short, lines: [], itemCount: 0, check: { status: "noTotal", counted: 0, difference: 0 } });
    assert.equal(t[0].problem, "noText");
    assert.match(t[0].message, /can see the receipt/); // an outline was found
    const none = photoTips(null, { ...short, lines: [], itemCount: 0, check: { status: "noTotal", counted: 0, difference: 0 } });
    assert.match(none[0].message, /couldn’t see any writing/);
  });
  test("not a receipt", () => {
    const lines = ["Shopping list", "- milk", "- bread", "- call mum"];
    assert.deepEqual(photoTips(null, { lines, itemCount: 0, check: { status: "noTotal", counted: 0, difference: 0 } }).map((t) => t.problem), ["notReceipt"]);
  });
  test("a receipt so far away that only a few words were read: 'closer', not 'not a receipt'", () => {
    // Measured on the iPhone simulator: Vision read 6 words of a receipt filling a small part of the photo
    const far: PhotoQuality = {
      regionBrightness: 0.879, clippedShare: 0, textRight: 0.394, meanConfidence: 0.917, height: 4032, textLeft: 0.279,
      tiltDegrees: 0, brightness: 0.445, textHeight: 0.004, textTop: 0.496, textHeightPx: 17.777, lowConfidenceShare: 0,
      angleSpread: 0, regionDarkShare: 0.001, inkContrast: 0.631, sharpness: 0.567, textCount: 6, width: 3024, textBottom: 0.323,
    };
    const lines = ["WOOLWORTHS", "Metro Carlton", "TAX INVOICE"];
    const t = photoTips(far, { lines, itemCount: 0, check: { status: "noTotal", counted: 0, difference: 0 } });
    assert.deepEqual(t.map((x) => x.problem), ["tooFar"]);
    assert.match(t[0].message, /closer/i);
  });
  test("a shopping list photographed well is still not a receipt", () => {
    const lines = ["Shopping list", "- milk", "- bread", "- call mum"];
    const t = photoTips(good, { lines, itemCount: 0, check: { status: "noTotal", counted: 0, difference: 0 } });
    assert.equal(t[0].problem, "notReceipt");
  });
  test("worst problems first, at most two", () => {
    const t = tips({ regionBrightness: 0.1, sharpness: 0.1, documentArea: 0.02, clippedShare: 0.2 });
    assert.deepEqual(t, ["tooDark", "blurry"]);
  });
  test("read fine: notes, not retakes", () => {
    const t = photoTips({ ...good, regionBrightness: 0.2 }, matches);
    assert.equal(t[0].severity, "note");
  });
  test("Android (no measurements): text checks still run", () => {
    const read: ReadOutcome = { lines: ["COLES", "Milk   3.10", "Bread   4.50"], itemCount: 2, check: { status: "noTotal", counted: 7.6, difference: 0 } };
    assert.deepEqual(photoTips(null, read).map((t) => t.problem), ["cutOff"]);
  });
  test("looksLikeReceipt", () => {
    assert.ok(looksLikeReceipt(RECEIPT));
    assert.ok(!looksLikeReceipt(["Recipe: pancakes", "2 cups flour", "1 egg"]));
    assert.ok(looksLikeReceipt(["A   1.00", "B   2.00", "C   3.00"], 3));
  });
});
