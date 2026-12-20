// src/modules/receipt/localParser.ts
// Reads a receipt's OCR lines into items without any AI, for phones without Apple Intelligence
// (and to double-check Apple Intelligence). Rules tuned for Australian receipts:
//   - "Name ..... 4.50" on one line, or names and prices split into two columns (OCR reads them apart)
//   - quantity and weight lines ("2 @ $2.75", "0.456 kg @ $3.90/kg")
//   - discounts, surcharges, subtotal / GST / payment lines, and the printed total
// Then it checks itself against the total and fixes what it can.
import { RawReceipt } from "./types";
import { round2, TOTAL_TOLERANCE } from "./normalize";

type Kind =
  | "product"
  | "total"
  | "subtotal"
  | "tax"
  | "payment"
  | "change"
  | "discount"
  | "fee"
  | "void"
  | "summary"
  | "info";

type Qty = { count: number; unit: number };

type Entry = {
  /** The line without its price. */
  text: string;
  amount: number | null;
  kind: Kind;
  qty: Qty | null;
  /** The quantity part as printed ("2 @ $5.60 EACH"). */
  qtyText: string | null;
  /** Line number, to keep items in receipt order. */
  line: number;
  /** The price had to be repaired ("1O.5O", "3:00"), so it might be wrong */
  fixed: boolean;
  /** Something that looks like a price but can't be read ("5.5e", ". 00") */
  damagedPrice: boolean;
};

type Item = { name: string; amount: number; category: string };
type Adjustment = { label: string; amount: number };

/* ---------- money ---------- */

// OCR often reads 0 as O and 1 as l/I inside prices ("1O.5O", "$l.99"), and the point as a colon
// at the end of an item's row ("Coca-Cola 1.25L   3:00"; not a time like 14:32 on a date line).
function fixOcrInMoney(line: string): string {
  let out = line.replace(/\$?\s?[\dOoIl]{1,5}[.,][\dOoIl]{2}(?![\dA-Za-z])/g, (tok) =>
    /\d/.test(tok) ? tok.replace(/[Oo]/g, "0").replace(/[Il]/g, "1") : tok
  );
  if (letters(out) >= 3 && !/\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\b(TIME|DATE|AM|PM)\b/i.test(out)) {
    out = out.replace(/(\s)(\d{1,4}):(\d{2})\s*$/, "$1$2.$3");
  }
  return out;
}

// A row that ends in something price-like that can't be read: "5.5e", ". 00", "1.-", "$3.8"
const DAMAGED_PRICE = /(?:\s|^)\$?(?:\d{1,4}[.,]\d?[A-Za-z]|\.+\s?\d{2}|\d{1,4}[.,]-|\d{1,4}[.,]\d)\s*$/;

function parseMoney(token: string): number | null {
  let t = token.replace(/[$\s]/g, "");
  const lastSep = Math.max(t.lastIndexOf("."), t.lastIndexOf(","));
  if (lastSep < 0) return null;
  t = t.slice(0, lastSep).replace(/[.,]/g, "") + "." + t.slice(lastSep + 1);
  const n = Number(t);
  return Number.isFinite(n) ? round2(n) : null;
}

// A price at the end of the line, maybe negative ("-2.00", "2.00-", "2.00 CR") and maybe followed by a
// GST / tax-code mark ("4.50 ^", "4.50 A", "4.50 #", "4.50 GST").
const PRICE_AT_END =
  /(^|[\s:=])(-\s?)?\$?\s?(\d{1,5}(?:,\d{3})*[.,]\d{2})(\s?-|\s?CR)?(?:\s*(?:[*#^~]{1,2}|[A-Z]{1,2}|GST|TAX))?\s*$/i;

// "3 x Long Black @ 4.50": count and name in front, unit price after
const QTY_FRONT = /^(\d{1,3})\s*[xX×]\s+(.+?)\s+@\s*\$?\s?(\d+[.,]\d{2})(?:\s*(?:EA|EACH))?(?=\s|$)/i;

const QTY_LINE =
  /(?:^|[\s(])(?:QTY\s*)?(\d+(?:[.,]\d+)?)\s*(KG|G|L|EA)?\s*(?:NET\s*)?(?:@|X|×|\*)\s*\$?\s?(\d+[.,]\d{2,3})\s*(?:\/\s*(?:KG|EA|EACH|G|L)|EACH|EA|PER\s*KG)?/i;

/* ---------- line kinds ---------- */

const RE = {
  void: /\b(VOID(ED)?|CANCEL(LED)?|ERROR\s+CORRECT(ION)?|ITEM\s+REMOVED|REFUND(ED)?|RETURN(ED)?)\b/,
  summary:
    /\bTOTAL\s+(SAVINGS?|DISCOUNTS?|ITEMS?|QTY|QUANTITY|GST|TAX|INCL|INCLUDES|POINTS|NO)\b|\b(ITEMS?|QTY)\s+(SOLD|PURCHASED|COUNT)\b|\bNO\.?\s+OF\s+ITEMS\b|\bYOU\s+SAVED\b|\bSAVED\b|\bPOINTS\b/,
  subtotal: /\bSUB[\s-]?TOTAL\b/,
  info: /\b(ABN|ACN|TAX\s+INVOICE|INVOICE|RECEIPT|PH|TEL|FAX|WWW|HTTPS?|STORE\s*(NO|#|ID)|TERMINAL|TERM|TRANS(ACTION)?|TXN|REF|CASHIER|OPERATOR|SERVED\s+BY|REG(ISTER)?|LANE|POS|THANK|THANKS|WELCOME|(?:OPENING|TRADING|STORE)\s+HOURS|FLYBUYS|EVERYDAY\s+REWARDS|MEMBER(SHIP)?|CUSTOMER|COPY|DATE|TIME|ORDER\s*(NO|#)|DOCKET|INV|PTY|LTD)\b|\bSTORE\s+\d+|\.COM|\.AU\b/,
  payment:
    /\b(EFTPOS|VISA|MASTER\s?CARD|AMEX|AMERICAN\s+EXPRESS|DEBIT|CREDIT|CASH|TENDER(ED)?|PAYMENT|PAID|APPLE\s?PAY|GOOGLE\s?PAY|PAYWAVE|PAYPASS|CONTACTLESS|APPROVED|AUTH(ORI[SZ]ED)?|GIFT\s+CARD)\b/,
  change: /\b(CHANGE|ROUNDING|ROUND(ED)?)\b/,
  tax: /\b(GST|TAX|INCL\.?|INCLUDES|VAT)\b/,
  total:
    /\b(TOTAL|AMOUNT\s+DUE|BALANCE\s+DUE|TOTAL\s+DUE|AMOUNT\s+PAYABLE|TO\s+PAY|GRAND\s+TOTAL|BALANCE|NETT?\s+TOTAL|SALE\s+TOTAL|AMOUNT)\b/,
  fee: /\b(SURCHARGE|CARD\s+FEE|SERVICE\s+(FEE|CHARGE)|DELIVERY(\s+FEE)?|GRATUITY|BOOKING\s+FEE|PUBLIC\s+HOLIDAY)\b|^\s*TIPS?\b(?!\s*TOP)/,
  discount:
    /\b(DISCOUNT|DISC|SAVE|SAVING|SAVINGS|PROMO(TION)?|PROMOTIONAL|COUPON|VOUCHER|LESS|MARKDOWN|MULTI[\s-]?BUY|PRICE\s+DROP|REDUCED|OFFER|STAFF|REDEEM(ED)?)\b/,
};

function letters(s: string): number {
  return (s.match(/[A-Za-z]/g) || []).length;
}

function classify(text: string): Kind {
  const u = text.toUpperCase();
  if (RE.void.test(u)) return "void";
  if (RE.summary.test(u)) return "summary";
  if (RE.subtotal.test(u)) return "subtotal";
  if (RE.info.test(u)) return "info";
  if (RE.payment.test(u)) return "payment";
  if (RE.change.test(u)) return "change";
  if (RE.total.test(u)) return "total";
  if (RE.tax.test(u)) return "tax";
  if (RE.fee.test(u)) return "fee";
  if (RE.discount.test(u)) return "discount";
  // Addresses, phone numbers, codes: mostly digits, few letters
  const digits = (u.match(/\d/g) || []).length;
  if (letters(u) < 3 || digits > letters(u) * 2) return "info";
  return "product";
}

function parseLine(raw: string, index: number): Entry {
  const plain = raw.replace(/\s+/g, " ").trim();
  const line = fixOcrInMoney(plain);

  let qty: Qty | null = null;
  let qtyText: string | null = null;
  const q = line.match(QTY_LINE);
  if (q) {
    const count = Number(q[1].replace(",", "."));
    const unit = parseMoney(q[3]);
    if (count > 0 && count < 1000 && unit !== null && unit > 0) {
      qty = { count, unit };
      qtyText = q[0].trim();
    }
  }

  let front: string | null = null;
  if (!qty) {
    const f = line.match(QTY_FRONT);
    const unit = f ? parseMoney(f[3]) : null;
    if (f && unit !== null && unit > 0 && letters(f[2]) >= 3) {
      qty = { count: Number(f[1]), unit };
      qtyText = `${f[1]} @ $${f[3]}`;
      front = f[2];
    }
  }

  let amount: number | null = null;
  let text = line;
  const m = line.match(PRICE_AT_END);
  if (m) {
    const value = parseMoney(m[3]);
    // On a quantity line with one price ("2 @ $2.75"), that price is the unit price, not the line total.
    const onlyUnitPrice = qty !== null && (line.match(/\d+[.,]\d{2}/g) || []).length === 1;
    if (value !== null && !onlyUnitPrice) {
      amount = m[2] || m[4] ? -value : value;
      text = line.slice(0, m.index! + m[1].length).trim();
    }
  }

  // The quantity part isn't part of the name
  if (front) text = front;
  else if (qty) text = text.replace(QTY_LINE, " ").replace(/[()]/g, " ").trim();
  text = text.replace(/[.\-_=:]{2,}/g, " ").replace(/\s+/g, " ").trim();

  const kind: Kind = text ? classify(text) : "product";
  const fixed = amount !== null && line !== plain;
  const damagedPrice = amount === null && !qty && DAMAGED_PRICE.test(line);
  if (damagedPrice) text = text.replace(DAMAGED_PRICE, "").trim();
  return { text, amount, kind, qty, qtyText, line: index, fixed, damagedPrice };
}

/* ---------- product blocks ---------- */

const money2 = (n: number) => n.toFixed(2);

/**
 * One product, one amount. A quantity or weight line ("2 @ $5.60 EACH", "0.946 kg @ $3.50/kg") is never a
 * product of its own: it joins the product it belongs to, and the block keeps exactly one line total —
 * wherever the receipt printed it (name line, quantity line, or both), or count × unit price if neither.
 *
 *   COLES FREE RANGE EGGS 12PK          COLES FREE RANGE EGGS 12PK   11.20
 *     2 @ $5.60 EACH   11.20      or      2 @ $5.60 EACH
 *   -> "COLES FREE RANGE EGGS 12PK (2 @ $5.60 EACH)   11.20"
 *
 * Without a price anywhere (names and prices read as separate columns) the row keeps no price, and the
 * price column pairs with it later. Safe to run twice.
 */
export function groupReceiptLines(lines: string[]): string[] {
  const entries = lines.map((line, i) => parseLine(line, i));
  const isDetail = (e: Entry) => e.qty !== null && letters(e.text) < 3;
  const isProduct = (e: Entry | undefined): e is Entry =>
    !!e && e.qty === null && e.kind === "product" && letters(e.text) >= 3 && (e.amount === null || e.amount > 0);
  const used = new Set<number>();
  const merged = new Map<number, string>(); // product line -> merged row

  const merge = (p: Entry, d: Entry, amount: number | null) => {
    merged.set(p.line, `${p.text} (${d.qtyText})${amount !== null ? `   ${money2(amount)}` : ""}`);
    used.add(p.line);
    used.add(d.line);
  };

  entries.forEach((d, i) => {
    if (!isDetail(d) || !d.qty) return;
    const lineTotal = d.amount !== null && d.amount > 0 ? d.amount : null;
    const computed = round2(d.qty.count * d.qty.unit);
    const near = (a: number | null, b: number) => a !== null && Math.abs(a - b) < 0.005;

    const prev = entries[i - 1];
    if (isProduct(prev) && !used.has(prev.line)) {
      if (prev.amount === null) return merge(prev, d, lineTotal); // total on the quantity line (or in a price column)
      if (lineTotal === null) {
        // total on the name line; "Milk 2.75" + "2 @ 2.75" means the name line showed the unit price
        return merge(prev, d, near(prev.amount, d.qty.unit) && d.qty.count !== 1 ? computed : prev.amount);
      }
      if (near(prev.amount, lineTotal) || near(prev.amount, d.qty.unit)) return merge(prev, d, lineTotal);
    }

    // Quantity printed above its product
    const next = entries[i + 1];
    if (isProduct(next) && !used.has(next.line)) {
      const total = lineTotal ?? computed;
      if (next.amount === null || near(next.amount, total)) return merge(next, d, next.amount ?? lineTotal);
    }
  });

  const out: string[] = [];
  entries.forEach((e, i) => {
    if (merged.has(e.line)) out.push(merged.get(e.line)!);
    else if (!used.has(e.line)) out.push(lines[i]);
  });
  return out;
}

/* ---------- names ---------- */

// Common shorthand on Australian supermarket receipts
const ABBREVIATIONS: Record<string, string> = {
  CHKN: "Chicken",
  CHK: "Chicken",
  BRST: "Breast",
  BNLS: "Boneless",
  SKNLS: "Skinless",
  MLK: "Milk",
  BRD: "Bread",
  WHT: "White",
  WHL: "Whole",
  ORG: "Organic",
  FRZN: "Frozen",
  FRZ: "Frozen",
  CHS: "Cheese",
  YOG: "Yoghurt",
  YGHT: "Yoghurt",
  VEG: "Veg",
  VEGS: "Vegetables",
  BTL: "Bottle",
  PK: "Pack",
  PKT: "Packet",
  CRM: "Cream",
  CHOC: "Chocolate",
  STRAWB: "Strawberries",
  BANANAS: "Bananas",
  APPL: "Apple",
  GRN: "Green",
  RD: "Red",
  LGE: "Large",
  SML: "Small",
  MED: "Medium",
  FR: "Free Range",
  MNC: "Mince",
  SAUS: "Sausages",
  TOM: "Tomato",
  TOMS: "Tomatoes",
  POT: "Potato",
  POTS: "Potatoes",
  ONIO: "Onion",
  CUCUMB: "Cucumber",
  LETT: "Lettuce",
  BROC: "Broccoli",
  CAPS: "Capsicum",
  PASTA: "Pasta",
};

const UNIT = /^(\d+(?:\.\d+)?)(KG|G|ML|L|PK|PCS?|X\d+)$/i;

export function cleanItemName(raw: string): string {
  let s = raw
    .replace(/^[*#^~+>\s]+/, "") // GST / promo marks in front
    .replace(/[*#^~]+$/, "")
    .replace(/^\d{4,}\s+/, "") // product codes, PLU, barcodes in front
    .replace(/\s+\d{6,}$/, "") // ... or at the end
    .replace(/^\d{1,2}\s*[xX@]\s+/, "") // "2 x Milk"
    .replace(/^\d{1,2}\s+(?=[A-Za-z]{3})/, "") // "2 Long Black"
    .replace(/\b(EACH|EA)\b\.?$/i, "")
    .replace(/^(COLES|WOOLWORTHS|WW|ALDI|IGA)\s+(?=\S+\s+\S)/i, "") // store's own brand: "COLES FULL CREAM MILK 3L"
    .replace(/[|{}[\]<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Fuel: "U91 Pump 3" -> "Fuel U91"
  const fuel = s.match(/\b(U91|U95|U98|E10|E85|ULP|PULP|DIESEL|PREMIUM\s+DIESEL|LPG)\b/i);
  if (fuel && /\b(PUMP|FUEL|UNLEADED|DIESEL)\b/i.test(s)) s = `Fuel ${fuel[1].toUpperCase()}`;

  const words = s.split(" ").map((w) => {
    // OCR mixes letters and digits in words: "OLIVE 011" -> "Oil", "M1LK" -> "MILK"
    if (/^[0O][1Il]{2}$/.test(w)) return "Oil";
    if (letters(w) >= 2 && /[01]/.test(w) && !/[2-9]/.test(w) && !UNIT.test(w)) {
      w = w.replace(/0/g, "O").replace(/1/g, "I");
    }
    const up = w.toUpperCase().replace(/[.,]$/, "");
    if (ABBREVIATIONS[up]) return ABBREVIATIONS[up];
    const unit = up.match(UNIT);
    if (unit) return unit[1] + unit[2].toLowerCase().replace(/^l$/, "L").replace(/^ml$/, "ml");
    if (/^[A-Z][A-Z'&-]*$/i.test(w) && w.length > 1) {
      // Title case words that were shouted ("FULL CREAM MILK" -> "Full Cream Milk")
      return w === w.toUpperCase() || w === w.toLowerCase() ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w;
    }
    return w;
  });
  s = words.join(" ").trim();
  return s;
}

/* ---------- store, date, category ---------- */

export type StoreInfo = { name: string; category: string };

const STORES: [RegExp, StoreInfo][] = [
  [/\bCOLES\b/i, { name: "Coles", category: "groceries" }],
  [/\bWOOLWORTHS\b|\bWOOLIES\b/i, { name: "Woolworths", category: "groceries" }],
  [/\bALDI\b/i, { name: "Aldi", category: "groceries" }],
  [/\bIGA\b/i, { name: "IGA", category: "groceries" }],
  [/\bCOSTCO\b/i, { name: "Costco", category: "groceries" }],
  [/\bHARRIS\s+FARM\b/i, { name: "Harris Farm", category: "groceries" }],
  [/\bFOODWORKS\b/i, { name: "Foodworks", category: "groceries" }],
  [/\bFOODLAND\b/i, { name: "Foodland", category: "groceries" }],
  [/\bDRAKES\b/i, { name: "Drakes", category: "groceries" }],
  [/\bSPAR\b/i, { name: "Spar", category: "groceries" }],
  [/\bMCDONALD'?S\b|\bMACCAS\b/i, { name: "McDonald's", category: "eating_out" }],
  [/\bKFC\b/i, { name: "KFC", category: "eating_out" }],
  [/\bHUNGRY\s+JACK'?S\b/i, { name: "Hungry Jack's", category: "eating_out" }],
  [/\bGUZMAN\b/i, { name: "Guzman y Gomez", category: "eating_out" }],
  [/\bDOMINO'?S\b/i, { name: "Domino's", category: "eating_out" }],
  [/\bSUBWAY\b/i, { name: "Subway", category: "eating_out" }],
  [/\bNANDO'?S\b/i, { name: "Nando's", category: "eating_out" }],
  [/\bGRILL'?D\b/i, { name: "Grill'd", category: "eating_out" }],
  [/\bOPORTO\b/i, { name: "Oporto", category: "eating_out" }],
  [/\bRED\s+ROOSTER\b/i, { name: "Red Rooster", category: "eating_out" }],
  [/\bUBER\s*EATS\b/i, { name: "Uber Eats", category: "eating_out" }],
  [/\bMENULOG\b/i, { name: "Menulog", category: "eating_out" }],
  [/\bDOORDASH\b/i, { name: "DoorDash", category: "eating_out" }],
  [/\bCAF[EÉ]\b|\bCOFFEE\b|\bRESTAURANT\b|\bPIZZ?ERIA\b|\bSUSHI\b|\bBAKERY\b|\bKEBAB\b/i, { name: "", category: "eating_out" }],
  [/\bAMPOL\b/i, { name: "Ampol", category: "private_transport" }],
  [/\bCALTEX\b/i, { name: "Caltex", category: "private_transport" }],
  [/\bBP\b/i, { name: "BP", category: "private_transport" }],
  [/\bSHELL\b/i, { name: "Shell", category: "private_transport" }],
  [/\b7[\s-]?ELEVEN\b/i, { name: "7-Eleven", category: "private_transport" }],
  [/\bUNITED\s+PETROLEUM\b/i, { name: "United Petroleum", category: "private_transport" }],
  [/\bCHEMIST\s+WAREHOUSE\b/i, { name: "Chemist Warehouse", category: "health" }],
  [/\bPRICELINE\b/i, { name: "Priceline", category: "health" }],
  [/\bTERRY\s+WHITE\b/i, { name: "TerryWhite Chemmart", category: "health" }],
  [/\bPHARMACY\b|\bCHEMIST\b/i, { name: "", category: "health" }],
  [/\bKMART\b/i, { name: "Kmart", category: "shopping" }],
  [/\bTARGET\b/i, { name: "Target", category: "shopping" }],
  [/\bBIG\s*W\b/i, { name: "Big W", category: "shopping" }],
  [/\bBUNNINGS\b/i, { name: "Bunnings", category: "shopping" }],
  [/\bOFFICEWORKS\b/i, { name: "Officeworks", category: "shopping" }],
  [/\bJB\s*HI[\s-]?FI\b/i, { name: "JB Hi-Fi", category: "shopping" }],
  [/\bIKEA\b/i, { name: "IKEA", category: "shopping" }],
  [/\bMYER\b/i, { name: "Myer", category: "shopping" }],
  [/\bDAVID\s+JONES\b/i, { name: "David Jones", category: "shopping" }],
  [/\bDAN\s+MURPHY'?S\b/i, { name: "Dan Murphy's", category: "shopping" }],
  [/\bBWS\b/i, { name: "BWS", category: "shopping" }],
  [/\bLIQUORLAND\b/i, { name: "Liquorland", category: "shopping" }],
  [/\bHOYTS\b|\bEVENT\s+CINEMAS?\b|\bVILLAGE\s+CINEMAS?\b|\bREADING\s+CINEMAS?\b/i, { name: "", category: "entertainment" }],
];

const CATEGORY_WORDS: [string, RegExp][] = [
  ["private_transport", /\b(UNLEADED|DIESEL|E10|U91|U95|U98|ULP|PULP|LPG|FUEL|PETROL|PARKING|CAR\s?WASH)\b/i],
  ["transport", /\b(MYKI|OPAL|GO\s?CARD|SMARTRIDER|METROCARD)\b/i],
  ["health", /\b(PANADOL|NUROFEN|IBUPROFEN|PARACETAMOL|VITAMINS?|PRESCRIPTION|SCRIPT|PLASTERS?|BANDAIDS?|ANTIHISTAMINE|COLD\s*&\s*FLU|MULTIVITAMIN)\b/i],
  ["personal_care", /\b(SHAMPOO|CONDITIONER|DEODORANT|DEO|TOOTHPASTE|TOOTHBRUSH|RAZORS?|BODY\s?WASH|SOAP|MOISTURI[SZ]ER|SUNSCREEN|COTTON\s+(BUDS|PADS)|TAMPONS?|PADS|LOTION|MAKEUP|MASCARA|HAIR)\b/i],
  ["eating_out", /\b(LATTE|CAPPUCCINO|FLAT\s+WHITE|LONG\s+BLACK|MOCHA|BURGER|FRIES|CHIPS\s+LGE|COMBO|MEAL|KEBAB|BURRITO|PIZZA|SUSHI|MUFFIN|CROISSANT|TOASTIE)\b/i],
  ["entertainment", /\b(TICKETS?|MOVIE|CINEMA|ADMIT|POPCORN)\b/i],
  ["subscriptions", /\b(NETFLIX|SPOTIFY|STAN|DISNEY\+?|SUBSCRIPTION|BINGE|KAYO)\b/i],
  [
    "groceries",
    /\b(MILK|BREAD|EGGS?|CHEESE|BUTTER|YOGH?URT|BANANAS?|APPLES?|ORANGES?|CHICKEN|BEEF|LAMB|PORK|MINCE|SAUSAGES?|RICE|PASTA|FLOUR|SUGAR|SALT|OIL|TOMATO(ES)?|POTATO(ES)?|ONIONS?|CARROTS?|LETTUCE|SPINACH|BROCCOLI|CAPSICUM|CUCUMBER|AVOCADO|GRAPES|BERRIES|STRAWBERRIES|CEREAL|OATS|COFFEE|TEA|JUICE|WATER|SNACKS?|BISCUITS?|CHOCOLATE|CHIPS|NOODLES|SAUCE|BEANS|TUNA|SALMON|FISH|PRAWNS|HAM|BACON|CREAM|FRUIT|VEG|VEGETABLES|LENTILS|SPICE|HONEY|JAM|PEANUT|NUTS|DIP|WRAPS|ROLLS|MUFFINS|TOFU)\b/i,
  ],
  ["shopping", /\b(BATTERIES|GLOBE|BULB|CABLE|CHARGER|TOWEL|SHEETS|PILLOW|CANDLE|STATIONERY|PEN|NOTEBOOK|DETERGENT|BLEACH|SPONGES?|BIN\s+BAGS|GLADWRAP|FOIL|TISSUES|TOILET\s+PAPER|PAPER\s+TOWEL|DISHWASH)\b/i],
];

/** A known shop named anywhere in the text ("seven eleven" must already be "7-eleven"). Used by voice add too. */
export function storeInText(text: string): StoreInfo | null {
  for (const [re, info] of STORES) if (re.test(text)) return info;
  return null;
}

/** The category a word in the text points to ("petrol" -> private_transport), or null. Used by voice add too. */
export function keywordCategory(text: string): string | null {
  for (const [category, re] of CATEGORY_WORDS) if (re.test(text)) return category;
  return null;
}

function findStore(lines: string[]): { store: string | null; category: string | null } {
  const top = lines.slice(0, 8).join("\n");
  const all = lines.join("\n");
  for (const text of [top, all]) {
    for (const [re, info] of STORES) {
      if (re.test(text)) return { store: info.name || firstNameLine(lines), category: info.category };
    }
  }
  return { store: firstNameLine(lines), category: null };
}

/** The first short, wordy line at the top that isn't an address, phone or ABN (usually the business name). */
function firstNameLine(lines: string[]): string | null {
  for (const line of lines.slice(0, 5)) {
    const t = line.trim();
    if (t.length < 3 || t.length > 32) continue;
    if (letters(t) < 3 || /\d{3,}/.test(t) || /\d[.,]\d{2}\b/.test(t)) continue;
    if (RE.info.test(t.toUpperCase())) continue;
    if (/\b(ST|STREET|RD|ROAD|AVE|PDE|HWY|VIC|NSW|QLD|WA|SA|TAS|ACT|NT|SHOP|LEVEL|CENTRE|PLAZA)\b/i.test(t)) continue;
    return cleanItemName(t);
  }
  return null;
}

const MONTHS: Record<string, number> = {
  JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, SEPT: 9, OCT: 10, NOV: 11, DEC: 12,
};

function iso(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  const date = new Date(y, m - 1, d);
  if (date.getMonth() !== m - 1) return null; // 31/02
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function findDate(lines: string[]): string | null {
  const text = lines.join("\n").toUpperCase();
  // 2026-12-15
  let m = text.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (m) {
    const r = iso(+m[1], +m[2], +m[3]);
    if (r) return r;
  }
  // 15/12/2026, 15-12-26, 15.12.2026 (Australia: day first; month first only if day-first is impossible)
  const re = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/g;
  while ((m = re.exec(text))) {
    const r = iso(+m[3], +m[2], +m[1]) ?? iso(+m[3], +m[1], +m[2]);
    if (r) return r;
  }
  // 15 Dec 2026, 15-DEC-26
  m = text.match(/\b(\d{1,2})[\s-]*(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEPT?|OCT|NOV|DEC)[A-Z]*[\s,-]*(\d{2,4})\b/);
  if (m) {
    const r = iso(+m[3], MONTHS[m[2]], +m[1]);
    if (r) return r;
  }
  // Dec 15, 2026
  m = text.match(/\b(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEPT?|OCT|NOV|DEC)[A-Z]*\s+(\d{1,2}),?\s+(\d{4})\b/);
  if (m) {
    const r = iso(+m[3], MONTHS[m[1]], +m[2]);
    if (r) return r;
  }
  return null;
}

export function guessCategory(name: string, storeCategory: string | null): string {
  // Words in the item beat the store, except at a supermarket, where only clear non-food words win
  for (const [category, re] of CATEGORY_WORDS) {
    if (!re.test(name)) continue;
    if (storeCategory === "groceries" && (category === "eating_out" || category === "shopping")) continue;
    if (storeCategory === "eating_out" && category === "groceries") return "eating_out";
    return category;
  }
  // At a servo, anything that isn't fuel is snacks and drinks
  if (storeCategory === "private_transport") return "groceries";
  return storeCategory ?? "other";
}

/* ---------- the parser ---------- */

/** "incl", "inc.", "includes", "included": GST already inside the prices */
const INCLUDES = /\bINC(L(UDE[SD]?)?)?\b\.?/;

/** What the parser found, with what it isn't sure of, for checkReceipt to weigh against the total. */
export type LocalReading = RawReceipt & {
  subtotal: number | null;
  /** GST printed on the receipt; included = "GST included in total" (most Australian receipts) */
  tax: { amount: number; included: boolean } | null;
  rounding: number | null;
  /** Item rows whose price can't be read ("Helga's Bread  5.5e") */
  priceless: string[];
};

type Found = { name: string; amount: number; line: number; unsure?: string };

export function parseReceiptLocally(rawLines: string[]): LocalReading {
  const lines = groupReceiptLines(rawLines);
  const entries = lines.map((line, i) => parseLine(line, i));
  const { store, category: storeCategory } = findStore(lines);

  const found: Found[] = [];
  const adjustments: Adjustment[] = [];
  const loose: { text: string; amount: number }[] = []; // prices that never matched a name
  const priceless: Entry[] = [];
  let total: number | null = null;
  let subtotal: number | null = null;
  let tax: { amount: number; included: boolean } | null = null;
  let rounding: number | null = null;
  let totalSeen = false;
  let refund = false;
  /** "TOTAL INCL GST 39.05": the total on some receipts, the GST on others. Decided at the end. */
  const totalOrTax: number[] = [];

  let pending: Entry[] = []; // names and labels whose price comes later (two-column receipts)
  let run: number[] = []; // prices on their own lines, in a row
  let skipAmount: number | null = null; // a quantity line's total that the price column repeats
  /** The last product taken, while nothing but its own detail lines came after it */
  let lastProduct: Found | null = null;

  const discount = (label: string, amount: number, line: number) => {
    const value = -Math.abs(amount);
    // A discount printed right under its item comes off that item ("Tim Tam 5.00 / Price reduced -1.50")
    if (lastProduct && line - lastProduct.line <= 2 && lastProduct.amount + value >= 0.01) {
      lastProduct.amount = round2(lastProduct.amount + value);
      lastProduct = null;
      return;
    }
    adjustments.push({ label: cleanItemName(label) || "Discount", amount: value });
  };

  const take = (label: Entry, amount: number, unsure?: string) => {
    const words = label.text.toUpperCase();
    switch (label.kind) {
      case "product": {
        if (totalSeen) return; // after the total: payment details, offers
        if (amount < 0) {
          // A minus on an item's row: an item taken off again, or a discount
          const undone = [...found].reverse().find((f) => Math.abs(f.amount + amount) < 0.005);
          if (undone) found.splice(found.indexOf(undone), 1);
          else discount(label.text, amount, label.line);
          lastProduct = null;
          return;
        }
        const item: Found = { name: label.text, amount, line: label.line };
        const why = unsure ?? (label.fixed ? "The price was hard to read" : garbled(label.text));
        if (why) item.unsure = why;
        found.push(item);
        lastProduct = item;
        return;
      }
      case "void": {
        // "VOID Milk -3.10": take the item off. A whole refund receipt: money back, not a cost.
        if (/\bREFUND\b/.test(words) && (amount < 0 || /\bTOTAL\b/.test(words))) refund = true;
        const undone = [...found].reverse().find((f) => Math.abs(f.amount - Math.abs(amount)) < 0.005);
        if (undone) found.splice(found.indexOf(undone), 1);
        lastProduct = null;
        return;
      }
      case "total":
        if (amount < 0) refund = true;
        if (total === null && amount > 0 && !INCLUDES.test(words)) total = amount;
        else if (total === null && amount > 0) totalOrTax.push(amount);
        totalSeen = totalSeen || total !== null;
        lastProduct = null;
        return;
      case "subtotal":
        if (subtotal === null && amount > 0) subtotal = amount;
        lastProduct = null;
        return;
      case "tax":
        if (tax === null && amount > 0) tax = { amount, included: INCLUDES.test(words) };
        return;
      case "change":
        if (/\bROUND/.test(words) && Math.abs(amount) <= 0.04) rounding = amount;
        return;
      case "discount":
        discount(label.text, amount, label.line);
        return;
      case "fee":
        adjustments.push({ label: cleanItemName(label.text) || "Fee", amount: Math.abs(amount) });
        lastProduct = null;
        return;
      case "info":
        // Loyalty dollars and vouchers are often printed with the member's card details: a minus is a saving
        if (amount < 0 && !totalSeen) discount(label.text, amount, label.line);
        else if (!totalSeen) loose.push({ text: label.text, amount });
        return;
      default:
        return; // payment, totals of savings: not part of the cost
    }
  };

  const sumOf = (list: { amount: number }[]) => round2(list.reduce((s, it) => s + it.amount, 0));

  const flushRun = () => {
    if (!run.length) return;
    // A lone price that equals everything so far is the total, even without a TOTAL label.
    if (run.length === 1 && found.length >= 2 && Math.abs(run[0] - sumOf(found) - sumOf(adjustments)) <= TOTAL_TOLERANCE) {
      if (total === null) total = run[0];
      totalSeen = true;
      pending = [];
      run = [];
      return;
    }
    if (pending.length) {
      // Line names and prices up from the bottom: names at the top without a price are usually the header.
      const n = Math.min(pending.length, run.length);
      const names = pending.slice(pending.length - n);
      // Names and prices that don't pair up evenly: each pairing is a guess
      const uneven = pending.length !== run.length ? "Matched to its price by position" : undefined;
      names.forEach((label, i) => take(label, run[i], uneven));
      pending.slice(0, pending.length - n).forEach(notePriceless);
      run.slice(n).forEach((amount) => loose.push({ text: "", amount }));
    } else {
      run.forEach((amount) => loose.push({ text: "", amount }));
    }
    pending = [];
    run = [];
  };

  // A row with an unreadable price, or a name without a price among the items (not the shop's header)
  const notePriceless = (e: Entry) => {
    if (!totalSeen && e.kind === "product" && letters(e.text) >= 4 && (e.damagedPrice || found.length > 0)) priceless.push(e);
  };

  const dropPending = () => {
    pending.forEach(notePriceless);
    pending = [];
  };

  for (const e of entries) {
    // Quantity / weight line: "2 @ $2.75  5.50" or "0.456 kg @ $3.90/kg"
    if (e.qty) {
      flushRun();
      const lineTotal = e.amount !== null && e.amount > 0 ? e.amount : round2(e.qty.count * e.qty.unit);
      if (letters(e.text) >= 3 && e.kind === "product") {
        take(e, lineTotal);
        if (e.amount === null) skipAmount = lineTotal;
      } else {
        const idx = [...pending].reverse().findIndex((p) => p.kind === "product");
        if (idx >= 0) {
          const at = pending.length - 1 - idx;
          take(pending[at], lineTotal);
          pending.splice(at, 1);
          if (e.amount === null) skipAmount = lineTotal;
        } else if (found.length && e.qty.count !== 1) {
          // "Milk 2L  2.75" then "2 @ 2.75": the product's real price is the line total
          const last = found[found.length - 1];
          if (Math.abs(last.amount - e.qty.unit) < 0.005) last.amount = lineTotal;
        }
      }
      continue;
    }

    if (e.amount === null) {
      flushRun();
      if (e.damagedPrice) {
        dropPending();
        notePriceless(e);
        continue;
      }
      if (e.kind !== "info" && (e.kind !== "product" || letters(e.text) >= 3)) pending.push(e);
      continue;
    }

    if (!e.text) {
      if (skipAmount !== null && Math.abs(e.amount - skipAmount) < 0.005) {
        skipAmount = null;
        continue;
      }
      run.push(e.amount);
      continue;
    }

    flushRun();
    dropPending();
    take(e, e.amount);
  }
  flushRun();
  dropPending();
  found.sort((a, b) => a.line - b.line);

  // A price equal to everything before it is an unlabelled subtotal / total, not a product.
  for (let i = found.length - 1; i >= 2; i--) {
    const before = round2(found.slice(0, i).reduce((s, it) => s + it.amount, 0));
    if (Math.abs(before - found[i].amount) <= TOTAL_TOLERANCE) {
      if (total === null && i === found.length - 1) total = found[i].amount;
      found.splice(i, 1);
    }
  }

  const adjSum = sumOf(adjustments);
  const counted = round2(sumOf(found) + adjSum);

  // "TOTAL INCL GST": the total when it matches the items, otherwise the GST
  for (const amount of totalOrTax) {
    if (total === null && Math.abs(amount - counted) <= TOTAL_TOLERANCE) total = amount;
    else if (tax === null && amount < counted / 5) tax = { amount, included: true };
  }

  // No printed total? Use the subtotal (with what came after it), or a stray price that matches the items.
  if (total === null) {
    if (subtotal !== null) total = round2(subtotal + adjSum);
    else {
      const match = loose.find((a) => Math.abs(a.amount - counted) <= TOTAL_TOLERANCE && found.length >= 2);
      if (match) {
        total = match.amount;
        loose.splice(loose.indexOf(match), 1);
      }
    }
  }

  const items = found.map((it) => {
    const name = cleanItemName(it.name);
    return {
      name,
      amount: it.amount,
      category: guessCategory(name, storeCategory),
      ...(it.unsure ? { unsure: it.unsure } : {}),
    };
  });

  return {
    store,
    date: findDate(lines),
    items,
    adjustments,
    total,
    loose,
    refund,
    subtotal,
    tax,
    rounding,
    priceless: priceless.map((e) => cleanItemName(e.text)).filter((n) => n.length >= 3),
  };
}

/** A name that OCR mangled ("Bab_ ..", "Tir", "Eane 12nk"): too few letters, or junk marks in it. */
function garbled(text: string): string | undefined {
  const t = text.trim();
  const l = letters(t);
  const visible = t.replace(/\s/g, "").length;
  if (l < 3 || /[_~|]|[-.]{2,}|[^\x20-\x7EÀ-ſ’'&%$#@!*()\/+,.:-]/.test(t) || l / Math.max(1, visible) < 0.5) {
    return "The name was hard to read";
  }
  return undefined;
}
