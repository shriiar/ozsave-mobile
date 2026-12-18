import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { cleanItemName, findDate, groupReceiptLines, guessCategory, parseReceiptLocally } from "../../src/modules/receipt/localParser";
import { keepItemsOnReceipt, stripSensitiveLines, toCostName } from "../../src/modules/receipt/normalize";

describe("item names", () => {
  const cases: [string, string][] = [
    ["COLES FULL CREAM MILK 3L", "Full Cream Milk 3L"],
    ["CHKN BRST FILLETS", "Chicken Breast Fillets"],
    ["42967342 BATH TOWEL GREY", "Bath Towel Grey"],
    ["2 x Flat White", "Flat White"],
    ["*GREEK YOGHURT 1KG", "Greek Yoghurt 1kg"],
    ["OLIVE 011 750ML", "Olive Oil 750ml"],
    ["M1LK 2L", "MILK 2L"],
    ["Pump 4 U91", "Fuel U91"],
  ];
  for (const [raw, want] of cases) test(`${raw} -> ${want}`, () => assert.equal(cleanItemName(raw).toUpperCase(), want.toUpperCase()));
  test("names fit the server's 3-20 characters", () => {
    assert.equal(toCostName("Helga's Wholemeal Bread 700g"), "Helga's Wholemeal");
    assert.equal(toCostName("Ab"), "Ab item");
    assert.equal(toCostName(""), "Receipt item");
  });
});

describe("dates (Australian receipts: day first)", () => {
  const cases: [string, string | null][] = [
    ["15/12/2026 14:32", "2026-12-15"],
    ["03/04/26", "2026-04-03"],
    ["2026-12-01", "2026-12-01"],
    ["15 Dec 2026", "2026-12-15"],
    ["15-DEC-26", "2026-12-15"],
    ["Dec 15, 2026", "2026-12-15"],
    ["12/25/2026", "2026-12-25"], // impossible day-first, so month first
    ["31/02/2026", null],
    ["Thank you", null],
  ];
  for (const [text, want] of cases) test(`${text} -> ${want}`, () => assert.equal(findDate([text]), want));
});

describe("categories", () => {
  test("words in the item win", () => assert.equal(guessCategory("Panadol 20 Tablets", null), "health"));
  test("at a supermarket, a coffee is groceries", () => assert.equal(guessCategory("Instant Coffee 150g", "groceries"), "groceries"));
  test("at a café, a muffin is eating out", () => assert.equal(guessCategory("Muffin", "eating_out"), "eating_out"));
  test("at a servo, snacks are groceries, fuel is transport", () => {
    assert.equal(guessCategory("Mars Bar", "private_transport"), "groceries");
    assert.equal(guessCategory("Fuel U91", "private_transport"), "private_transport");
  });
  test("unknown is other", () => assert.equal(guessCategory("Widget", null), "other"));
});

describe("quantity lines join their product", () => {
  test("below the product", () => assert.deepEqual(groupReceiptLines(["EGGS 12PK", "2 @ $5.60 EACH   11.20"]), ["EGGS 12PK (2 @ $5.60 EACH)   11.20"]));
  test("name line showed the unit price", () => assert.deepEqual(groupReceiptLines(["Milk 2L   2.75", "2 @ $2.75"]), ["Milk 2L (2 @ $2.75)   5.50"]));
  test("weighed", () => {
    const r = parseReceiptLocally(["Bananas", "0.456 kg @ $3.90/kg   1.78", "TOTAL   1.78"]);
    assert.deepEqual(r.items!.map((i) => i.amount), [1.78]);
  });
  test("safe to run twice", () => {
    const once = groupReceiptLines(["EGGS 12PK", "2 @ $5.60 EACH   11.20"]);
    assert.deepEqual(groupReceiptLines(once), once);
  });
});

describe("privacy and trust", () => {
  test("card numbers are dropped before anything reads the receipt", () => {
    const kept = stripSensitiveLines(["Milk   3.10", "VISA ************4821", "4321 5678 9012 3456", "MASTERCARD ....5678", "*1234", "TOTAL   3.10"]);
    assert.deepEqual(kept, ["Milk   3.10", "TOTAL   3.10"]);
  });
  test("an item a model made up (price not printed, name not printed) is dropped", () => {
    const lines = ["Milk   3.10", "Bread   4.50"];
    const kept = keepItemsOnReceipt([{ name: "Milk", amount: 3.1 }, { name: "Avocado", amount: 2.9 }, { name: "Milk", amount: 6.2 }], lines);
    assert.deepEqual(kept.map((k) => k.name), ["Milk", "Milk"]); // 6.20 = 2 × a printed 3.10, and the name is printed
  });
});
