// OCR text of receipts as the phone reads them (one string per row), with the answer worked out by
// hand. All made up: shop layouts are typical of Australian receipts, but no real customer's receipt.
//
// `expect.amounts` are the items in order; `suggestions` are the amounts offered as "might be on the
// receipt" instead of being added. Leave a field out to not check it.

export type ReceiptCase = {
  name: string;
  lines: string[];
  expect: {
    status: "matches" | "noTotal" | "short" | "over";
    total?: number | null;
    amounts?: number[];
    names?: string[]; // each item name contains this (case ignored), in order
    count?: number;
    adjustments?: number[];
    suggestions?: number[];
    store?: string | null;
    date?: string | null;
    category?: string; // every item
    refund?: boolean;
  };
};

const row = (name: string, price: string | number) => {
  const p = typeof price === "number" ? price.toFixed(2) : price;
  return `${name}   ${p}`;
};

/* ---------- Woolworths ---------- */

export const WOOLWORTHS: ReceiptCase[] = [
  {
    name: "Woolworths: basic shop, weighed bananas, 2 @, price reduced, GST line",
    lines: [
      "WOOLWORTHS", "Woolworths Metro Carlton", "ABN 88 000 014 675", "TAX INVOICE",
      row("Full Cream Milk 2L", 3.1), row("Helga's Wholemeal Bread", 5.5), row("Free Range Eggs 12pk", 6.9),
      row("Bananas Cavendish", 3.83), "0.958 kg @ $4.00/kg", row("Tim Tam Original 200g", 5.0), row("Price Reduced", "-1.50"),
      row("Greek Yoghurt 1kg", 6.5), row("Coca-Cola 1.25L", 3.8), "2 @ $1.90",
      row("TOTAL", 33.13), row("EFTPOS", 33.13), row("GST INCLUDED IN TOTAL", 0.98),
      "Everyday Rewards Card 9343", "15/12/2026 14:32",
    ],
    expect: {
      status: "matches", total: 33.13, amounts: [3.1, 5.5, 6.9, 3.83, 3.5, 6.5, 3.8],
      names: ["milk", "helga", "eggs", "bananas", "tim tam", "yoghurt", "coca-cola"],
      adjustments: [], suggestions: [], store: "Woolworths", date: "2026-12-15", category: "groceries",
    },
  },
  {
    name: "Woolworths: multi-buy saving comes off the item above it",
    lines: [
      "WOOLWORTHS", "TAX INVOICE",
      row("Coca-Cola 1.25L", 3.8), "2 @ $1.90", row("Multi-buy 2 for $3.00", "-0.80"),
      row("Smiths Chips 170g", 4.5), row("TOTAL", 7.5), row("EFTPOS", 7.5),
    ],
    expect: { status: "matches", total: 7.5, amounts: [3.0, 4.5], adjustments: [] },
  },
  {
    name: "Woolworths: Everyday Rewards dollars off the whole shop",
    lines: [
      "WOOLWORTHS", "ABN 88 000 014 675",
      row("Chicken Breast Fillets", 11.25), row("Basmati Rice 2kg", 7.0), row("Baby Spinach 120g", 3.5),
      row("SUBTOTAL", 21.75), row("Everyday Rewards $10 off", "-10.00"), row("TOTAL", 11.75), row("VISA", 11.75),
    ],
    expect: { status: "matches", total: 11.75, amounts: [11.25, 7.0, 3.5], adjustments: [-10] },
  },
  {
    name: "Woolworths: weighed item with NET weight on one line",
    lines: [
      "WOOLWORTHS",
      "Bananas Cavendish", "NET 1.234kg @ $3.90/kg   4.81",
      row("Brown Onions 1kg", 2.9), row("TOTAL", 7.71),
    ],
    expect: { status: "matches", total: 7.71, amounts: [4.81, 2.9] },
  },
  {
    name: "Woolworths: an item voided at the register",
    lines: [
      "WOOLWORTHS",
      row("Full Cream Milk 2L", 3.1), row("Sourdough Loaf", 6.0), row("VOID Full Cream Milk 2L", "-3.10"),
      row("Butter 250g", 4.2), row("TOTAL", 10.2), row("EFTPOS", 10.2),
    ],
    expect: { status: "matches", total: 10.2, amounts: [6.0, 4.2], names: ["sourdough", "butter"] },
  },
  {
    name: "Woolworths: names and prices read as two columns",
    lines: [
      "WOOLWORTHS", "TAX INVOICE",
      "Full Cream Milk 2L", "Free Range Eggs 12pk", "Greek Yoghurt 1kg", "Baby Spinach 120g",
      "3.10", "6.90", "6.50", "3.50",
      row("TOTAL", 20.0),
    ],
    expect: { status: "matches", total: 20.0, amounts: [3.1, 6.9, 6.5, 3.5], names: ["milk", "eggs", "yoghurt", "spinach"] },
  },
];

/* ---------- Coles ---------- */

export const COLES: ReceiptCase[] = [
  {
    name: "Coles: TOTAL INCLUDES GST is the GST, not the total",
    lines: [
      "COLES", "Coles Brunswick East", "ABN 45 004 189 708",
      row("Coles Full Cream Milk 3L", 4.65), row("Tasty Cheese Block 500g", 7.5), row("Navel Oranges 1.5kg", 5.0),
      row("Total", 17.15), row("TOTAL INCLUDES GST", 0.0 + 1.23), row("MASTERCARD", 17.15),
    ],
    expect: { status: "matches", total: 17.15, amounts: [4.65, 7.5, 5.0], store: "Coles" },
  },
  {
    name: "Coles: quantity line under the eggs, total on the quantity line",
    lines: [
      "COLES",
      "COLES FREE RANGE EGGS 12PK", "2 @ $5.60 EACH   11.20",
      row("Wholemeal Bread 700g", 3.8), row("TOTAL", 15.0),
    ],
    expect: { status: "matches", total: 15.0, amounts: [11.2, 3.8] },
  },
  {
    name: "Coles: promotional price under an item",
    lines: [
      "COLES",
      row("Arnott's Shapes 175g", 4.0), row("PROMOTIONAL PRICE", "-1.00"),
      row("Pasta Sauce 500g", 2.8), row("TOTAL", 5.8), row("EFTPOS", 5.8),
    ],
    expect: { status: "matches", total: 5.8, amounts: [3.0, 2.8], adjustments: [] },
  },
  {
    name: "Coles: Flybuys dollars redeemed at the end",
    lines: [
      "COLES",
      row("Salmon Fillets 2pk", 12.5), row("Chicken Thigh 1kg", 12.0),
      row("SUBTOTAL", 24.5), row("Flybuys Dollars Redeemed", "-10.00"), row("TOTAL", 14.5), row("VISA", 14.5),
    ],
    expect: { status: "matches", total: 14.5, amounts: [12.5, 12.0], adjustments: [-10] },
  },
  {
    name: "Coles: no TOTAL row, only a subtotal",
    lines: ["COLES", row("Plain Flour 2kg", 2.6), row("White Sugar 2kg", 3.2), row("SUBTOTAL", 5.8), row("MASTERCARD", 5.8)],
    expect: { status: "matches", total: 5.8, amounts: [2.6, 3.2] },
  },
];

/* ---------- Aldi ---------- */

export const ALDI: ReceiptCase[] = [
  {
    name: "Aldi: GST code letters after prices, 2 x price",
    lines: [
      "ALDI STORES", "ABN 90 156 052 175",
      "Milk Full Cream 2L   2.79 A", "Bread Wholemeal 650g   2.49 A",
      "Tinned Tomatoes 400g", "2 x 1.29   2.58 A",
      "Dishwashing Liquid   3.49 B",
      "Total   11.35", "Card   11.35",
    ],
    expect: { status: "matches", total: 11.35, amounts: [2.79, 2.49, 2.58, 3.49], store: "Aldi" },
  },
  {
    name: "Aldi: Special Buy markdown",
    lines: ["ALDI", row("Special Buy Air Fryer", 69.99), row("Markdown", "-20.00"), row("Total", 49.99), row("Card", 49.99)],
    expect: { status: "matches", total: 49.99, amounts: [49.99] },
  },
];

/* ---------- Kmart, Bunnings ---------- */

export const SHOPS: ReceiptCase[] = [
  {
    name: "Kmart: keycodes in front of the items",
    lines: [
      "KMART", "Kmart Burwood", "ABN 73 004 700 485",
      "42967342 BATH TOWEL GREY   8.00", "43108822 LED DESK LAMP   15.00", "42511890 STORAGE BASKET   6.00",
      row("TOTAL", 29.0), row("EFTPOS", 29.0), "Keep your receipt",
    ],
    expect: { status: "matches", total: 29.0, amounts: [8, 15, 6], names: ["bath towel", "led desk lamp", "storage basket"], store: "Kmart" },
  },
  {
    name: "Kmart: a refund receipt is not a cost",
    lines: ["KMART", "REFUND", row("42967342 BATH TOWEL GREY", "-8.00"), row("REFUND TOTAL", "-8.00"), row("EFTPOS", "-8.00")],
    expect: { status: "noTotal", count: 0, refund: true },
  },
  {
    name: "Bunnings: 2 x price with the line total",
    lines: ["BUNNINGS WAREHOUSE", "Cable Ties 100pk", "2 x $3.98   7.96", row("Paint Roller", 12.5), row("TOTAL", 20.46)],
    expect: { status: "matches", total: 20.46, amounts: [7.96, 12.5], store: "Bunnings" },
  },
  {
    name: "IGA: saving right under the item",
    lines: ["IGA", row("Peanut Butter 375g", 4.3), row("Saving", "-0.50"), row("Strawberry Jam", 3.6), row("TOTAL", 7.4)],
    expect: { status: "matches", total: 7.4, amounts: [3.8, 3.6] },
  },
  {
    name: "Chemist Warehouse: health items",
    lines: ["CHEMIST WAREHOUSE", row("Panadol 20 Tablets", 4.99), row("Nurofen 24pk", 8.99), row("TOTAL", 13.98)],
    expect: { status: "matches", total: 13.98, amounts: [4.99, 8.99], category: "health" },
  },
  {
    name: "Dan Murphy's: wine and beer",
    lines: ["DAN MURPHY'S", row("Shiraz 750ml", 18.99), row("Pale Ale 6pk", 22.0), row("TOTAL", 40.99), row("VISA", 40.99)],
    expect: { status: "matches", total: 40.99, amounts: [18.99, 22.0] },
  },
];

/* ---------- Cafés and takeaway ---------- */

export const CAFES: ReceiptCase[] = [
  {
    name: "Café: Sunday surcharge and a tip",
    lines: [
      "LITTLE BEAN CAFE", "12 Smith St Fitzroy VIC", "ABN 51 824 753 556",
      row("2 Flat White", 10.0), row("1 Banana Bread", 6.5), row("1 Smashed Avo", 19.0),
      row("Sunday Surcharge 10%", 3.55), row("Tip", 3.0), row("TOTAL", 42.05), row("VISA", 42.05), "14/12/2026 10:05",
    ],
    expect: {
      status: "matches", total: 42.05, amounts: [10, 6.5, 19], names: ["flat white", "banana bread", "smashed avo"],
      adjustments: [3.55, 3.0], category: "eating_out", date: "2026-12-14",
    },
  },
  {
    name: "Café: 'Total inc GST' is the total here",
    lines: ["THE COFFEE CLUB", row("Large Latte", 6.0), row("Toastie Ham Cheese", 12.5), row("Muffin", 6.0), row("Total inc GST", 24.5), row("GST", 2.23)],
    expect: { status: "matches", total: 24.5, amounts: [6, 12.5, 6] },
  },
  {
    name: "Café: 3 x Long Black @ 4.50 with no line total",
    lines: ["CAFE", "3 x Long Black @ 4.50", row("Croissant", 5.5), row("TOTAL", 19.0)],
    expect: { status: "matches", total: 19.0, amounts: [13.5, 5.5] },
  },
  {
    name: "Uber Eats: delivery and service fees",
    lines: ["Uber Eats", row("Chicken Burrito", 16.9), row("Corn Chips", 4.5), row("Delivery Fee", 3.99), row("Service Fee", 2.14), row("Total", 27.53)],
    expect: { status: "matches", total: 27.53, amounts: [16.9, 4.5], adjustments: [3.99, 2.14] },
  },
  {
    name: "Tip Top bread is bread, not a tip",
    lines: ["IGA", row("Tip Top White Bread", 3.5), row("TOTAL", 3.5)],
    expect: { status: "matches", total: 3.5, amounts: [3.5], adjustments: [] },
  },
];

/* ---------- Fuel ---------- */

export const FUEL: ReceiptCase[] = [
  {
    name: "Ampol: fuel litres @ price per litre, plus a drink",
    lines: [
      "AMPOL", "Ampol Foodary Preston",
      "Pump 4 U91 42.10L @ $1.899/L   79.95", row("Mount Franklin 600ml", 3.5),
      row("TOTAL", 83.45), row("MASTERCARD", 83.45), row("GST INCLUDED", 7.59),
    ],
    expect: { status: "matches", total: 83.45, amounts: [79.95, 3.5], names: ["fuel u91", "mount franklin"], store: "Ampol" },
  },
  {
    name: "BP: card surcharge",
    lines: ["BP", "Unleaded 91 Pump 2   80.00", row("Card Surcharge 0.5%", 0.4), row("TOTAL", 80.4)],
    expect: { status: "matches", total: 80.4, amounts: [80.0], adjustments: [0.4], category: "private_transport" },
  },
];

/* ---------- GST, rounding, totals ---------- */

export const TOTALS: ReceiptCase[] = [
  {
    name: "Invoice with GST added on top of the subtotal",
    lines: ["HANDY TRADES PTY LTD", "TAX INVOICE", row("Labour 2 hours", 80.0), row("Parts", 20.0), row("Subtotal", 100.0), row("GST", 10.0), row("Total", 110.0)],
    expect: { status: "matches", total: 110.0, amounts: [80, 20], adjustments: [10] },
  },
  {
    name: "Cash rounding brings it to the total",
    lines: ["MILK BAR", row("Paddle Pop", 2.5), row("Newspaper", 3.37), row("Rounding", "-0.02"), row("TOTAL", 5.85), row("CASH", 10.0), row("CHANGE", 4.15)],
    expect: { status: "matches", total: 5.85, amounts: [2.5, 3.37] },
  },
  {
    name: "TOTAL AUD with a dollar sign",
    lines: ["OFFICEWORKS", row("A4 Paper 500 sheets", "$7.50"), row("Pens 10pk", "$4.00"), "TOTAL AUD   $11.50"],
    expect: { status: "matches", total: 11.5, amounts: [7.5, 4.0] },
  },
  {
    name: "Balance due",
    lines: ["PIZZERIA", row("Margherita", 18.0), row("Garlic Bread", 7.0), row("Balance Due", 25.0)],
    expect: { status: "matches", total: 25.0, amounts: [18, 7] },
  },
  {
    name: "Missing total: items only",
    lines: ["FRUIT MARKET", row("Mangoes 2 for", 5.0), row("Cherries 500g", 12.0)],
    expect: { status: "noTotal", total: null, amounts: [5, 12], suggestions: [] },
  },
  {
    name: "Total doesn't match: a price no item took fills the gap (offered, not added)",
    lines: ["COLES", row("Butter 250g", 4.2), row("Cheese 500g", 7.5), "~~ ##   5.50", row("TOTAL", 17.2)],
    expect: { status: "short", total: 17.2, amounts: [4.2, 7.5], suggestions: [5.5] },
  },
  {
    name: "Total doesn't match: one item read twice (taken out, offered back)",
    lines: ["WOOLWORTHS", row("Greek Yoghurt 1kg", 6.5), row("Greek Yoghurt 1kg", 6.5), row("Baby Spinach 120g", 3.5), row("TOTAL", 10.0)],
    expect: { status: "matches", total: 10.0, amounts: [6.5, 3.5], suggestions: [6.5] },
  },
  {
    name: "Total doesn't match and nothing explains it: the difference is offered as one item",
    lines: ["IGA", row("Bread", 4.0), row("Milk", 3.0), row("TOTAL", 12.0)],
    expect: { status: "short", total: 12.0, amounts: [4, 3], suggestions: [5] },
  },
  {
    name: "Items more than the total, no single culprit: nothing taken out, user checks",
    lines: ["IGA", row("Bread", 4.0), row("Milk", 3.0), row("Eggs", 6.0), row("TOTAL", 11.5)],
    expect: { status: "over", total: 11.5, amounts: [4, 3, 6], suggestions: [] },
  },
];

/* ---------- Unsure readings ---------- */

export const UNSURE: ReceiptCase[] = [
  {
    name: "Price with letter O for zero, and the total proves it: added",
    lines: ["COLES", row("Sourdough Loaf", "6.5O"), row("Butter 250g", 4.2), row("TOTAL", 10.7)],
    expect: { status: "matches", total: 10.7, amounts: [6.5, 4.2], suggestions: [] },
  },
  {
    name: "Price with letter O for zero and no total: offered, not added",
    lines: ["COLES", row("Sourdough Loaf", "6.5O"), row("Butter 250g", 4.2)],
    expect: { status: "noTotal", amounts: [4.2], suggestions: [6.5] },
  },
  {
    name: "Unreadable price on one row: what's left of the total is offered for that row",
    lines: ["WOOLWORTHS", row("Full Cream Milk 2L", 3.1), "Helga's Wholemeal Bread   5.5e", row("Free Range Eggs 12pk", 6.9), row("TOTAL", 15.5)],
    expect: { status: "short", amounts: [3.1, 6.9], suggestions: [5.5] },
  },
  {
    name: "Two unreadable rows: the difference is offered as one 'Other items'",
    lines: ["WOOLWORTHS", row("Full Cream Milk 2L", 3.1), "Tim Tam Original   . 00", "Baby Spinach 120g   3.5", row("TOTAL", 12.1)],
    expect: { status: "short", amounts: [3.1], suggestions: [9.0] },
  },
  {
    name: "Garbled name, total proves it",
    lines: ["COLES", row("Bab_ Spin..", 3.5), row("Milk 2L", 3.1), row("TOTAL", 6.6)],
    expect: { status: "matches", amounts: [3.5, 3.1], suggestions: [] },
  },
  {
    name: "Garbled name, doesn't add up: offered",
    lines: ["COLES", row("Bab_ Spin..", 3.5), row("Milk 2L", 3.1), row("TOTAL", 9.1)],
    expect: { status: "short", amounts: [3.1] },
  },
  {
    name: "Colon read for the decimal point",
    lines: ["WOOLWORTHS", row("Coca-Cola 1.25L", "3:80"), row("Chips", 4.5), row("TOTAL", 8.3), "15/12/2026 14:32"],
    expect: { status: "matches", total: 8.3, amounts: [3.8, 4.5], date: "2026-12-15" },
  },
];

/* ---------- Not receipts, privacy ---------- */

export const OTHER: ReceiptCase[] = [
  {
    name: "A chat screenshot is not a receipt",
    lines: ["Mum", "Are you coming on Sunday?", "Yes! I'll bring dessert", "Great, see you at 1", "Delivered"],
    expect: { status: "noTotal", count: 0 },
  },
  {
    name: "Card numbers never reach the readers",
    lines: ["COLES", row("Milk 2L", 3.1), row("TOTAL", 3.1), "VISA ************4821", "CARD NO 4321 5678 9012 3456", row("VISA", 3.1)],
    expect: { status: "matches", total: 3.1, amounts: [3.1] },
  },
];

/* ---------- Small, big and very long ---------- */

const GROCERIES = [
  "Milk", "Bread", "Eggs", "Cheese", "Butter", "Yoghurt", "Bananas", "Apples", "Oranges", "Carrots", "Onions",
  "Potatoes", "Broccoli", "Capsicum", "Cucumber", "Lettuce", "Spinach", "Tomatoes", "Avocado", "Lemons",
  "Chicken", "Mince", "Sausages", "Ham", "Salmon", "Rice", "Pasta", "Sauce", "Flour", "Sugar",
];

function bigReceipt(count: number): ReceiptCase {
  const lines = ["WOOLWORTHS", "ABN 88 000 014 675", "TAX INVOICE"];
  const amounts: number[] = [];
  for (let i = 0; i < count; i++) {
    const amount = Math.round((1.15 + ((i * 37) % 23) * 0.55) * 100) / 100;
    amounts.push(amount);
    lines.push(row(`${GROCERIES[i % GROCERIES.length]} Pack ${i + 1}`, amount));
  }
  const total = Math.round(amounts.reduce((a, b) => a + b, 0) * 100) / 100;
  lines.push(row("TOTAL", total), row("EFTPOS", total));
  return { name: `${count} items`, lines, expect: { status: "matches", total, amounts, suggestions: [] } };
}

export const SIZES: ReceiptCase[] = [
  {
    name: "Small: one coffee",
    lines: ["CAFE", row("Flat White", 5.0), row("TOTAL", 5.0)],
    expect: { status: "matches", total: 5.0, amounts: [5.0] },
  },
  bigReceipt(12),
  bigReceipt(30),
  bigReceipt(60),
  bigReceipt(90),
];

export const ALL: ReceiptCase[] = [...WOOLWORTHS, ...COLES, ...ALDI, ...SHOPS, ...CAFES, ...FUEL, ...TOTALS, ...UNSURE, ...OTHER, ...SIZES];
