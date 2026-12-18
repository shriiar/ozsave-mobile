// Photos with real problems (made by tools/make_photos.py, read by the app's own Swift reader through
// tools/ocr_cli.swift): each gets the right tip, and the reading is checked against the total.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { joinPictures } from "../../src/modules/receipt/combine";
import { buildReading } from "../../src/modules/receipt/pipeline";
import { PhotoQuality } from "../../src/modules/receipt/types";
import photos from "./fixtures/photos.json";

type Photo = { file: string; rows: string[]; quality: PhotoQuality };
const all = photos as Photo[];
const photo = (file: string) => {
  const p = all.find((x) => x.file === file);
  if (!p) throw new Error(`no fixture ${file}`);
  return p;
};
const read = (file: string) => {
  const p = photo(file);
  return buildReading(p.rows, p.quality, null);
};
const problems = (file: string) => read(file).photoTips.map((t) => t.problem);

describe("Good photos: no tips, totals match", () => {
  for (const file of ["good_woolies", "good_woolies_sideways_exif", "good_cafe", "slightly_blurry_woolies", "crumpled_woolies"]) {
    test(file, () => {
      const r = read(file);
      assert.deepEqual(r.photoTips, []);
      assert.equal(r.check.status, "matches");
      assert.deepEqual(r.suggestions, []);
    });
  }
  test("Woolworths photo: 10 items, $54.88, the price reduction comes off the Tim Tams", () => {
    const r = read("good_woolies");
    assert.equal(r.items.length, 10);
    assert.equal(r.total, 54.88);
    assert.equal(r.items.find((i) => /tim tam/i.test(i.name))?.amount, 3.5);
    assert.equal(r.store, "Woolworths");
    assert.equal(r.date, "2026-12-15");
  });
  test("a photo stored sideways (iPhone orientation tag) reads the same as an upright one", () => {
    assert.deepEqual(read("good_woolies_sideways_exif").items, read("good_woolies").items);
  });
  test("café photo: the Sunday surcharge is counted", () => {
    const r = read("good_cafe");
    assert.deepEqual(r.adjustments.map((a) => a.amount), [3.55]);
    assert.equal(r.total, 39.05);
  });
});

describe("Bad photos: a plain-words tip for each", () => {
  const cases: [string, string, "retake" | "note"][] = [
    ["blurry_woolies", "blurry", "retake"],
    ["dark_woolies", "tooDark", "note"],
    ["far_woolies", "tooFar", "retake"],
    ["angled_woolies", "angled", "note"],
    ["cutoff_bottom_woolies", "cutOff", "retake"],
    ["faded_woolies", "faded", "note"],
    ["glare_woolies", "glare", "retake"],
    ["crumpled_hard_woolies", "crumpled", "retake"],
    ["torn_woolies", "torn", "retake"],
    ["long_coles_whole", "tooLong", "retake"],
    ["long_coles_top_half", "cutOff", "retake"],
    ["long_coles_bottom_half", "cutOff", "retake"],
    ["not_receipt_note", "notReceipt", "retake"],
    ["not_receipt_no_text", "noText", "retake"],
  ];
  for (const [file, problem, severity] of cases) {
    test(`${file} -> ${problem} (${severity})`, () => {
      const tips = read(file).photoTips;
      const tip = tips.find((t) => t.problem === problem);
      assert.ok(tip, `expected ${problem}, got ${tips.map((t) => t.problem).join(",") || "none"}`);
      assert.equal(tip!.severity, severity);
      assert.ok(tip!.message.length > 20 && !/[{}]/.test(tip!.message));
    });
  }

  test("the exact words for too far, too long, blurry, dark", () => {
    const msg = (file: string, p: string) => read(file).photoTips.find((t) => t.problem === p)!.message;
    assert.match(msg("far_woolies", "tooFar"), /Take a closer picture of just the items/);
    assert.match(msg("long_coles_whole", "tooLong"), /two pictures/);
    assert.match(msg("blurry_woolies", "blurry"), /Hold the phone steady/);
    assert.match(msg("dark_woolies", "tooDark"), /flash/);
  });

  test("a dark, faded or angled photo that still reads correctly only gets a note, and its items go in", () => {
    for (const file of ["dark_woolies", "faded_woolies", "angled_woolies"]) {
      const r = read(file);
      assert.equal(r.check.status, "matches", file);
      assert.ok(r.photoTips.every((t) => t.severity === "note"), file);
    }
  });

  test("long and cut-off receipts offer a second picture", () => {
    for (const file of ["long_coles_whole", "cutoff_bottom_woolies", "long_coles_top_half"]) {
      assert.ok(read(file).photoTips.some((t) => t.secondPhoto), file);
    }
  });

  test("never more than two tips at once", () => {
    for (const p of all) assert.ok(buildReading(p.rows, p.quality, null).photoTips.length <= 2, p.file);
  });

  test("a photo with no writing or not a receipt has no items", () => {
    assert.equal(read("not_receipt_no_text").items.length, 0);
    assert.equal(read("not_receipt_note").items.length, 0);
  });
});

describe("Bad photos: never guess", () => {
  test("blurry: the bread's price is unreadable, so it's offered for the $5.50 left of the total", () => {
    const r = read("blurry_woolies");
    assert.equal(r.check.status, "short");
    assert.deepEqual(r.suggestions.map((s) => [s.name, s.amount]), [["Helga's Wholemeal", 5.5]]);
  });
  test("glare hides three items: the $13.50 they come to is offered, not added", () => {
    const r = read("glare_woolies");
    assert.equal(r.check.status, "short");
    assert.equal(r.check.difference, 13.5);
    assert.deepEqual(r.suggestions.map((s) => s.amount), [13.5]);
  });
  test("too far: misread prices are not 'fixed' with a made-up difference", () => {
    const r = read("far_woolies");
    assert.ok(r.suggestions.every((s) => s.name !== "Other items"));
    assert.ok(r.warnings.length > 0);
  });
  test("cut off or torn: no total, so the user is asked to check", () => {
    for (const file of ["cutoff_bottom_woolies", "torn_woolies"]) {
      const r = read(file);
      assert.equal(r.check.status, "noTotal", file);
      assert.ok(r.warnings.some((w) => /couldn.t find the receipt total/i.test(w)), file);
    }
  });
});

describe("A long receipt in two pictures", () => {
  const top = photo("long_coles_top_half").rows;
  const bottom = photo("long_coles_bottom_half").rows;
  test("top then bottom: all 60 items, matching $292.65", () => {
    const r = buildReading(joinPictures(top, bottom), null, null);
    assert.equal(r.items.length, 60);
    assert.equal(r.total, 292.65);
    assert.equal(r.check.status, "matches");
    assert.deepEqual(r.suggestions, []);
  });
  test("bottom then top: the same", () => {
    const r = buildReading(joinPictures(bottom, top), null, null);
    assert.equal(r.items.length, 60);
    assert.equal(r.check.status, "matches");
  });
  test("the rows both pictures show are kept once", () => {
    const joined = joinPictures(top, bottom);
    assert.equal(joined.filter((l) => /Plain Flour/.test(l)).length, 1);
    assert.equal(joined.filter((l) => /Corn Flakes/.test(l)).length, 1);
  });
});
