"use strict";
(() => {
  // src/modules/receipt/types.ts
  var COST_CATEGORIES = [
    "groceries",
    "rent",
    "utilities",
    "transport",
    "private_transport",
    "eating_out",
    "shopping",
    "health",
    "entertainment",
    "education",
    "subscriptions",
    "personal_care",
    "insurance",
    "travel",
    "other"
  ];

  // src/modules/receipt/normalize.ts
  var COST_NAME_MIN = 3;
  var COST_NAME_MAX = 20;

  // src/modules/receipt/localParser.ts
  var STORES = [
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
    [/\bHOYTS\b|\bEVENT\s+CINEMAS?\b|\bVILLAGE\s+CINEMAS?\b|\bREADING\s+CINEMAS?\b/i, { name: "", category: "entertainment" }]
  ];
  var CATEGORY_WORDS = [
    ["private_transport", /\b(UNLEADED|DIESEL|E10|U91|U95|U98|ULP|PULP|LPG|FUEL|PETROL|PARKING|CAR\s?WASH)\b/i],
    ["transport", /\b(MYKI|OPAL|GO\s?CARD|SMARTRIDER|METROCARD)\b/i],
    ["health", /\b(PANADOL|NUROFEN|IBUPROFEN|PARACETAMOL|VITAMINS?|PRESCRIPTION|SCRIPT|PLASTERS?|BANDAIDS?|ANTIHISTAMINE|COLD\s*&\s*FLU|MULTIVITAMIN)\b/i],
    ["personal_care", /\b(SHAMPOO|CONDITIONER|DEODORANT|DEO|TOOTHPASTE|TOOTHBRUSH|RAZORS?|BODY\s?WASH|SOAP|MOISTURI[SZ]ER|SUNSCREEN|COTTON\s+(BUDS|PADS)|TAMPONS?|PADS|LOTION|MAKEUP|MASCARA|HAIR)\b/i],
    ["eating_out", /\b(LATTE|CAPPUCCINO|FLAT\s+WHITE|LONG\s+BLACK|MOCHA|BURGER|FRIES|CHIPS\s+LGE|COMBO|MEAL|KEBAB|BURRITO|PIZZA|SUSHI|MUFFIN|CROISSANT|TOASTIE)\b/i],
    ["entertainment", /\b(TICKETS?|MOVIE|CINEMA|ADMIT|POPCORN)\b/i],
    ["subscriptions", /\b(NETFLIX|SPOTIFY|STAN|DISNEY\+?|SUBSCRIPTION|BINGE|KAYO)\b/i],
    [
      "groceries",
      /\b(MILK|BREAD|EGGS?|CHEESE|BUTTER|YOGH?URT|BANANAS?|APPLES?|ORANGES?|CHICKEN|BEEF|LAMB|PORK|MINCE|SAUSAGES?|RICE|PASTA|FLOUR|SUGAR|SALT|OIL|TOMATO(ES)?|POTATO(ES)?|ONIONS?|CARROTS?|LETTUCE|SPINACH|BROCCOLI|CAPSICUM|CUCUMBER|AVOCADO|GRAPES|BERRIES|STRAWBERRIES|CEREAL|OATS|COFFEE|TEA|JUICE|WATER|SNACKS?|BISCUITS?|CHOCOLATE|CHIPS|NOODLES|SAUCE|BEANS|TUNA|SALMON|FISH|PRAWNS|HAM|BACON|CREAM|FRUIT|VEG|VEGETABLES|LENTILS|SPICE|HONEY|JAM|PEANUT|NUTS|DIP|WRAPS|ROLLS|MUFFINS|TOFU)\b/i
    ],
    ["shopping", /\b(BATTERIES|GLOBE|BULB|CABLE|CHARGER|TOWEL|SHEETS|PILLOW|CANDLE|STATIONERY|PEN|NOTEBOOK|DETERGENT|BLEACH|SPONGES?|BIN\s+BAGS|GLADWRAP|FOIL|TISSUES|TOILET\s+PAPER|PAPER\s+TOWEL|DISHWASH)\b/i]
  ];
  function storeInText(text) {
    for (const [re, info] of STORES) if (re.test(text)) return info;
    return null;
  }
  function keywordCategory(text) {
    for (const [category, re] of CATEGORY_WORDS) if (re.test(text)) return category;
    return null;
  }

  // src/modules/voice/everyday.ts
  var EVERYDAY = new Set(
    "a an and are all also any as at be been bill bills book both bought bread breakfast brought bus but buy by can car cash cheese chicken coffee cost costs day dinner did do dollar dollars drink drinks each eggs else equally every fish five food for four friday from fruit fuel gas gave get gift go got groceries had half has have he her him his home house how i if in is it just juice last lunch made me meat milk monday money month more my need new nine no not now of off on one only or other our out owe owes paid park pay pays petrol phone pizza please power put rent rice saturday share shared she shop shopping six so some split spend spent sunday ten than that the their them then there they thing things this three thursday ticket tickets to today tomorrow tonight too train tuesday two uber us use very want was water we wednesday week went were what when who will with yesterday you your about actually add after again ago another around away back because before being best better big both called cheap could does doing done down during earlier early evening evenly ever extra few fifty fill filled first full getting going good great had half halves have having here hey into keep kind large last late later left let like little long lot made make many maybe medium most much myself next nice night nothing okay old once open order ordered over own pack pair per piece plus pretty quick quickly really regular right roughly round same second several size small something spending still such sure take taken taking tell thanks these those through total total uh um under until up used using via way well while whole without work worth would yeah year years yes afternoon april august december february january july june march may morning november october september weekend weekly monthly yearly minute minutes hour hours days weeks months eight eighteen eighty eleven fifteen fourteen forty hundred nineteen ninety seven seventeen seventy sixteen sixty thirteen thirty thousand twelve twenty zero amount balance bank bucks cent cents charge charged credit debit deposit fee fees fine fortnight price refund tax tip transfer airport bike cab drive fare ferry flight flights parking private public rego ride road scooter service servo station taxi toll tolls tram transport travel trip truck tyre tyres tank van wash apple apples bacon bagel bakery banana bananas bar beans beef beer beers berries biscuits bottle box broccoli brunch burger burgers butter cafe cake candy capsicum carrot carrots cereal chili chilli chips chocolate coke cookie cookies corn cream cucumber curry deli dessert dip dumplings energy feed fries garlic ginger grapes groceries grocery gum ham herbs honey ice jam kebab lamb lemon lemons lettuce lime limes lollies mango mangoes meal meals melon mince mushrooms noodles nuts oat oats oil olive onion onions orange oranges pasta peach peas pear pears pepper pie pies plum pork potato potatoes prawn prawns ramen roll rolls salad salmon salt sandwich sauce sausage sausages snack snacks soda soup spice spices spinach spirits steak strawberries sugar sushi sweets takeaway tea toast tofu tomato tomatoes tuna turkey veg vegetables veggies vodka wine wines wrap wraps yoghurt yogurt basil biryani chai coriander curries dates dill flour ghee halal hummus kale kombucha lentils masala matcha mint miso naan paratha parsley paste protein rosemary samosa sourdough tacos tim tams vegemite weetbix bags balm bath battery batteries bed bedding belt bin bleach blanket bleach book books bowl broom brush bulb cable candle candles card cards case chair charger cleaner cleaning clothes coat couch cover curtain cushion desk detergent dishes dress electric electricity fan fire flowers foil fridge furniture garden gear gifts glass gloves grill hat heater hose household iron jacket jeans kettle key keys kitchen knife lamp laptop laundry lid light lights lip lipstick mat mattress mop mug nappies nail nails net oven pan pans paint paper pants pen pens phone pillow pillows plant plants plate plates pot pots printer purse rug screen shampoo sheet sheets shelf shirt shirts shoe shoes shorts soap socks sponge sponges suit table tape tissue tissues toaster toilet tools contact fryer guitar ink kitty lenses litter marker markers mouse pad pads strings tablet tablets toothpaste towel towels toy toys trash tv umbrella vacuum wallet washing watch wood aid appointment barber beach bowling checkup chemist cinema clinic club class concert course cream dentist doctor education entertainment event exam eye eyes film fitness fun game games gp gym hair haircut health hospital hotel insurance internet internship kids lesson lessons library makeup massage medical medication medicine membership mobile movie movies museum music optometrist party payment pet pets pharmacy physio pill pills plan pool pub razor rental repair repairs salon school script show ski skin sport sports stamps store streaming subscription surgery swim theatre ticket tickets tuition uni utilities utility vet visit vitamin vitamins wifi yoga zoo dog cat baby eating out personal care other category".split(" ")
  );
  var NAME_OR_WORD = new Set(
    "amber art bob cole daisy dot drew faith frank grace grant hope iris ivy jack jade joy lily mark max miles pat pearl pip ray rob robin rose ruby sandy sky summer violet wade".split(" ")
  );
  function isThing(word) {
    const w = word.toLowerCase().replace(/'s$/, "");
    if (EVERYDAY.has(w) || /\d/.test(w)) return true;
    return !!keywordCategory(w) || !!storeInText(w);
  }

  // src/modules/voice/names.ts
  function similarity(a, b) {
    if (a === b) return 1;
    if (!a.length || !b.length) return 0;
    const range = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
    const aHit = new Array(a.length).fill(false);
    const bHit = new Array(b.length).fill(false);
    let matches = 0;
    for (let i = 0; i < a.length; i++) {
      for (let j = Math.max(0, i - range); j < Math.min(b.length, i + range + 1); j++) {
        if (bHit[j] || a[i] !== b[j]) continue;
        aHit[i] = bHit[j] = true;
        matches++;
        break;
      }
    }
    if (!matches) return 0;
    let k = 0;
    let swaps = 0;
    for (let i = 0; i < a.length; i++) {
      if (!aHit[i]) continue;
      while (!bHit[k]) k++;
      if (a[i] !== b[k]) swaps++;
      k++;
    }
    const jaro = (matches / a.length + matches / b.length + (matches - swaps / 2) / matches) / 3;
    let prefix = 0;
    while (prefix < 4 && a[prefix] === b[prefix]) prefix++;
    return jaro + prefix * 0.1 * (1 - jaro);
  }
  var letters = (s) => String(s != null ? s : "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z]/g, "");
  function soundKey(word) {
    let w = letters(word);
    if (!w) return "";
    w = w.replace(/ph/g, "f").replace(/(?:bh|v|w)/g, "b").replace(/(?:dh|th)/g, "d").replace(/(?:kh|ck|q|gh|g)/g, "k").replace(/c(?=[eiy])/g, "s").replace(/c/g, "k").replace(/^x/, "z").replace(/x/g, "ks").replace(/(?:sh|z)/g, "s").replace(/j/g, "s").replace(/y/g, "i");
    const first = w[0];
    const rest = w.slice(1).replace(/[aeiouh]/g, "");
    return (first + rest).replace(/(.)\1+/g, "$1");
  }
  function isFirstName(heard, fullName) {
    const h = letters(heard.replace(/['’]s$/, ""));
    return !!h && h === letters(String(fullName != null ? fullName : "").trim().split(/\s+/)[0]);
  }
  function nearlySame(heard, fullName) {
    const h = letters(heard.replace(/['’]s$/, ""));
    const first = letters(String(fullName != null ? fullName : "").trim().split(/\s+/)[0]);
    if (h.length < 3 || !first) return false;
    const key = soundKey(h);
    return similarity(h, first) >= 0.92 && Math.abs(h.length - first.length) <= 1 || key.length >= 3 && key === soundKey(first);
  }
  function nameScore(heard, fullName) {
    const h = letters(heard);
    const full = String(fullName != null ? fullName : "").trim();
    if (!h || !full) return 0;
    const first = letters(full.split(/\s+/)[0]);
    const whole = letters(full);
    const spelled = Math.max(similarity(h, first), similarity(h, whole));
    const hk = soundKey(h);
    const sounded = hk.length >= 2 ? Math.max(similarity(hk, soundKey(first)), similarity(hk, soundKey(whole))) * 0.95 : 0;
    return Math.max(spelled, sounded);
  }
  function readName(heard, housemates) {
    var _a, _b;
    const ranked = housemates.filter((m) => m.name).map((m) => ({ id: m.id, score: nameScore(heard, m.name) })).sort((a, b) => b.score - a.score);
    if (!ranked.length) return { id: null, suggestions: [], close: false };
    const [top, second] = ranked;
    const clear = !second || second.score <= top.score - 0.05;
    const firstLetter = letters(heard)[0];
    const topName = letters((_b = (_a = housemates.find((m) => m.id === top.id)) == null ? void 0 : _a.name) != null ? _b : "");
    if (clear && (top.score >= 0.88 || top.score >= 0.84 && firstLetter === topName[0])) {
      return { id: top.id, suggestions: [], close: true };
    }
    const close = ranked.filter((r) => r.score >= 0.7).slice(0, 2);
    return { id: null, suggestions: (close.length ? close : ranked.slice(0, 4)).map((r) => r.id), close: close.length > 0 };
  }

  // src/modules/voice/parseSpokenCost.ts
  var MAX_SENTENCE = 300;
  var table = (o) => Object.assign(/* @__PURE__ */ Object.create(null), o);
  var SMALL = table({
    zero: 0,
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    eleven: 11,
    twelve: 12,
    thirteen: 13,
    fourteen: 14,
    fifteen: 15,
    sixteen: 16,
    seventeen: 17,
    eighteen: 18,
    nineteen: 19
  });
  var TENS = table({ twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 });
  var ORDINALS = table({
    first: 1,
    second: 2,
    third: 3,
    fourth: 4,
    fifth: 5,
    sixth: 6,
    seventh: 7,
    eighth: 8,
    ninth: 9,
    tenth: 10,
    eleventh: 11,
    twelfth: 12,
    thirteenth: 13,
    fourteenth: 14,
    fifteenth: 15,
    sixteenth: 16,
    seventeenth: 17,
    eighteenth: 18,
    nineteenth: 19,
    twentieth: 20,
    thirtieth: 30
  });
  var WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  var MONTHS = table({
    january: 1,
    jan: 1,
    february: 2,
    feb: 2,
    march: 3,
    april: 4,
    apr: 4,
    may: 5,
    june: 6,
    jun: 6,
    july: 7,
    jul: 7,
    august: 8,
    aug: 8,
    september: 9,
    sept: 9,
    sep: 9,
    october: 10,
    oct: 10,
    november: 11,
    nov: 11,
    december: 12,
    dec: 12
  });
  var MONTH_RE = "(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|apr|jun|jul|aug|sept|sep|oct|nov|dec)";
  var CATEGORY_NAMES = [
    [/\b(?:grocery|food) shopping\b/, "groceries", "Groceries"],
    [/\bgroceries\b|\bgrocery\b/, "groceries", "Groceries"],
    [/\bprivate transport\b/, "private_transport", "Private transport"],
    [/\bpublic transport\b/, "transport", "Public transport"],
    [/\beating out\b/, "eating_out", "Eating out"],
    [/\bpersonal care\b/, "personal_care", "Personal care"],
    [/\butilities\b|\butility\b/, "utilities", "Utilities"],
    [/\brent\b/, "rent", "Rent"],
    [/\bshopping\b/, "shopping", "Shopping"],
    [/\bhealth\b/, "health", "Health"],
    [/\bentertainment\b/, "entertainment", "Entertainment"],
    [/\beducation\b/, "education", "Education"],
    [/\bsubscriptions?\b/, "subscriptions", "Subscription"],
    [/\binsurance\b/, "insurance", "Insurance"],
    [/\btravel\b|\bholidays?\b/, "travel", "Travel"],
    // "the other day" isn't a category: only "other" said as one
    [/\b(?:category|as|under|in)\s+other\b|\bother category\b/, "other", "Other"]
  ];
  var SPOKEN_WORDS = [
    [/\b(?:uber eats|menulog|doordash|takeaway|take away|lunch|dinner|breakfast|brunch|coffees?|cafe|restaurant|pizza|burgers?|kebab|sushi|maccas|snack pack)\b/, "eating_out"],
    [/\b(?:fuel|petrol|unleaded|diesel|parking|tolls?|car wash|rego|registration|mechanic|tyres?|car service|taxi|uber|didi|ola)\b/, "private_transport"],
    [/\b(?:train|bus|tram|ferry|opal|myki|go card|metro)\b/, "transport"],
    [/\b(?:electricity|power bill|gas bill|water bill|internet|wifi|nbn|phone bill)\b/, "utilities"],
    [/\b(?:doctor|gp|dentist|medicine|medicines|medication|medical|hospital|clinic|pharmacy|chemist|physio|prescription|vitamins|gym)\b/, "health"],
    [/\b(?:haircut|barber|hairdresser|salon|nails|toiletries)\b/, "personal_care"],
    [/\b(?:movies?|cinema|concert|tickets?|bowling|games?|pub|drinks)\b/, "entertainment"],
    [/\b(?:netflix|spotify|stan|disney|youtube premium|icloud|binge|kayo|apple music|prime video)\b/, "subscriptions"],
    [/\b(?:flights?|hotel|airbnb|accommodation)\b/, "travel"],
    [/\b(?:textbooks?|course|tuition|uni fees)\b/, "education"],
    [/\b(?:clothes|shoes|shirt|jeans|household|kmart|bunnings)\b/, "shopping"],
    [/\b(?:milk|bread|eggs|fruit|veggies|vegetables|meat|chicken)\b/, "groceries"]
  ];
  var FILLER = /* @__PURE__ */ new Set([
    "i",
    "i've",
    "ive",
    "we",
    "took",
    "had",
    "grabbed",
    "went",
    "spent",
    "spend",
    "bought",
    "buy",
    "got",
    "get",
    "paid",
    "pay",
    "for",
    "at",
    "on",
    "from",
    "um",
    "uh",
    "umm",
    "er",
    "like",
    "so",
    "just",
    "it",
    "it's",
    "its",
    "was",
    "that",
    "worth",
    "of",
    "the",
    "a",
    "an",
    "some",
    "my",
    "to",
    "and",
    "category",
    "is",
    "as",
    "under",
    "dollars",
    "cents",
    "add",
    "cost",
    "station",
    "about",
    "around",
    "roughly",
    "total",
    "today",
    "okay",
    "ok",
    "please",
    "put",
    "in",
    "me"
  ]);
  var pad = (n) => String(n).padStart(2, "0");
  var ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  var addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  var plain = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  var round22 = (n) => Math.round(n * 100) / 100;
  function tidy(raw) {
    let t = ` ${String(raw != null ? raw : "").toLowerCase()} `.replace(/[’‘`]/g, "'").replace(/[“”"]/g, " ").replace(/\s+/g, " ");
    t = t.replace(/\b(?:7|seven)\s?(?:-|\/)?\s?(?:11|eleven)\b/g, "7-eleven");
    t = t.replace(/\b(?:bucks?|dollars?|aud)\b/g, "dollars");
    t = t.replace(/(\d),(\d{3})\b/g, "$1$2");
    t = t.replace(/\b([a-z]+)-([a-z]+)\b/g, (m, a, b) => (a in TENS || a in SMALL) && (b in SMALL || b in TENS) ? `${a} ${b}` : m);
    t = t.replace(/\b(twenty|thirty)[\s-]+(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)\b/g, (_, tens, ord) => `${TENS[tens] + ORDINALS[ord]}th`);
    t = t.replace(new RegExp(`\\b(the\\s+)(${Object.keys(ORDINALS).join("|")})\\b`, "g"), (_, the, ord) => `${the}${ORDINALS[ord]}th`);
    t = t.replace(new RegExp(`\\b(${Object.keys(ORDINALS).join("|")})(\\s+of\\s+${MONTH_RE})\\b`, "g"), (_, ord, rest) => `${ORDINALS[ord]}th${rest}`);
    return numberWordsToDigits(t);
  }
  function readInt(toks, i) {
    let total = 0;
    let cur = 0;
    let j = i;
    let state = "start";
    let any = false;
    while (j < toks.length) {
      const w = toks[j];
      if (w === "a" && state === "start" && (toks[j + 1] === "hundred" || toks[j + 1] === "thousand")) {
        cur = 1;
        state = "unit";
        j++;
        any = true;
        continue;
      }
      if (w === "and" && (state === "hundred" || state === "thousand") && (toks[j + 1] in SMALL || toks[j + 1] in TENS)) {
        j++;
        continue;
      }
      const open = state === "start" || state === "hundred" || state === "thousand";
      if (w in SMALL) {
        if (open) cur += SMALL[w];
        else if (state === "tens" && SMALL[w] > 0 && SMALL[w] < 10) cur += SMALL[w];
        else break;
        state = "unit";
      } else if (w in TENS) {
        if (!open) break;
        cur += TENS[w];
        state = "tens";
      } else if (w === "hundred") {
        if (state !== "unit" && state !== "tens") break;
        cur *= 100;
        state = "hundred";
      } else if (w === "thousand") {
        if (state === "start" || state === "thousand") break;
        total += (cur || 1) * 1e3;
        cur = 0;
        state = "thousand";
      } else break;
      any = true;
      j++;
    }
    return any ? { value: total + cur, next: j, state } : null;
  }
  function numberWordsToDigits(text) {
    const toks = text.replace(/([,.;!?])(\s|$)/g, " $1 ").split(/\s+/).filter(Boolean);
    const out = [];
    let i = 0;
    while (i < toks.length) {
      const r = readInt(toks, i);
      if (!r) {
        out.push(toks[i]);
        i++;
        continue;
      }
      let value = r.value;
      let j = r.next;
      if (toks[j] === "point") {
        let digits = "";
        let k = j + 1;
        while (k < toks.length && (toks[k] === "oh" || toks[k] in SMALL && SMALL[toks[k]] < 10)) {
          digits += toks[k] === "oh" ? "0" : String(SMALL[toks[k]]);
          k++;
        }
        if (digits) {
          value = Number(`${value}.${digits}`);
          j = k;
        }
      } else if (value < 1e3 && (r.state === "unit" || r.state === "tens")) {
        if (toks[j] === "oh" && toks[j + 1] in SMALL && SMALL[toks[j + 1]] < 10) {
          value += SMALL[toks[j + 1]] / 100;
          j += 2;
        } else {
          const cents = readInt(toks, j);
          if (cents && cents.value >= 10 && cents.value <= 99 && cents.state !== "hundred" && cents.state !== "thousand") {
            value += cents.value / 100;
            j = cents.next;
          }
        }
      }
      out.push(String(round22(value)));
      i = j;
    }
    return ` ${out.join(" ")} `.replace(/ ([,.;!?])/g, "$1");
  }
  function findMoney(t) {
    var _a, _b;
    const found = [];
    const res = [
      // $20, $4.50, $4 and 50 cents
      /\$\s?(\d+(?:\.\d{1,2})?)(?:\s+(?:and\s+)?(\d{1,2})\s*cents)?/g,
      // 20 dollars, 4 dollars 50, 4 dollars and 50 cents
      /\b(\d+(?:\.\d{1,2})?)\s*dollars(?:\s+(?:and\s+)?(\d{2}|\d{1,2}(?=\s*cents))(?:\s*cents)?)?/g
    ];
    for (const re of res) {
      let m;
      while (m = re.exec(t)) {
        if (/[\d.,]/.test((_a = t[m.index - 1]) != null ? _a : "")) continue;
        const span = { start: m.index, end: m.index + m[0].length };
        if (found.some((f) => span.start < f.span.end && f.span.start < span.end)) continue;
        found.push({ value: round22(Number(m[1]) + (m[2] ? Number(m[2]) / 100 : 0)), span });
      }
    }
    for (const m of t.matchAll(/\b(\d{1,2})\s*cents\b/g)) {
      if (/[\d.,]/.test((_b = t[m.index - 1]) != null ? _b : "")) continue;
      const span = { start: m.index, end: m.index + m[0].length };
      if (found.some((f) => span.start < f.span.end && f.span.start < span.end)) continue;
      found.push({ value: Number(m[1]) / 100, span });
    }
    found.sort((a, b) => a.span.start - b.span.start);
    const usable = found.filter((f) => f.value >= 0.01 && f.value <= 1e5);
    if (usable.length) {
      const distinct = [...new Set(usable.map((f) => f.value))];
      const notes = distinct.length > 1 ? [`I heard more than one amount (${distinct.map(money).join(" and ")}), so I used ${money(distinct[0])}.`] : [];
      return { amount: usable[0].value, spans: found.map((f) => f.span), notes };
    }
    return { amount: null, spans: [], notes: [] };
  }
  function findPlainNumber(t) {
    var _a, _b;
    const bare = [];
    for (const m of t.matchAll(/\d+(?:\.\d{1,2})?/g)) {
      const start = m.index;
      const end = start + m[0].length;
      const before = t.slice(0, start);
      const after = t.slice(end);
      if (/[\w.$-]$/.test(before) || /^[\w%-]/.test(after) || /^\.\d/.test(after)) continue;
      const prevWord = (_a = before.trim().split(/\s+/).pop()) != null ? _a : "";
      const nextWord = (_b = after.trim().split(/[\s,.;!?]+/)[0]) != null ? _b : "";
      if (["u", "e", "premium", "unleaded", "number", "the", "pump"].includes(prevWord)) continue;
      if (/^(unleaded|octane|days?|weeks?|months?|am|pm|percent|km|kms|litres?|liters?|l|kg|grams?|minutes?|hours?|of|people|ways)$/.test(nextWord)) continue;
      const value = Number(m[0]);
      if (Number.isInteger(value) && value <= 12 && /^[a-z]+$/.test(nextWord) && !FOLLOW_OK.has(nextWord)) continue;
      if (value < 0.01 || value > 1e5) continue;
      bare.push({ value, span: { start, end } });
    }
    if (!bare.length) return { amount: null, spans: [], notes: [] };
    const pick = bare[bare.length - 1];
    const notes = bare.length > 1 ? [`I heard more than one number, so I used ${money(pick.value)}.`] : [];
    return { amount: pick.value, spans: [pick.span], notes };
  }
  var FOLLOW_OK = /* @__PURE__ */ new Set([
    "for",
    "at",
    "on",
    "from",
    "split",
    "shared",
    "share",
    "yesterday",
    "today",
    "and",
    "with",
    "paid",
    "category",
    "in",
    "to",
    "last",
    "this",
    "it",
    "the",
    "a",
    "an",
    "private",
    "public",
    "eating",
    "groceries",
    "shopping",
    "health",
    "entertainment",
    "education",
    "rent",
    "utilities",
    "travel",
    "insurance",
    "subscription",
    "personal",
    "fuel",
    "petrol"
  ]);
  var money = (n) => `$${n.toFixed(2)}`;
  function findDate(t, today) {
    const spanOf = (m2) => [{ start: m2.index, end: m2.index + m2[0].length }];
    const notFuture = (d) => d.getTime() > today.getTime() ? null : d;
    const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    let m = t.match(/\b(?:on\s+)?(?:the\s+)?day before yesterday\b/);
    if (m) return { date: ymd(addDays(base, -2)), spans: spanOf(m) };
    m = t.match(/\b(?:on\s+)?yesterday(?:\s+(?:morning|afternoon|evening|night))?\b|\blast night\b/);
    if (m) return { date: ymd(addDays(base, -1)), spans: spanOf(m) };
    m = t.match(/\b(\d{1,2}) days? ago\b/);
    if (m && +m[1] <= 366) return { date: ymd(addDays(base, -Number(m[1]))), spans: spanOf(m) };
    m = t.match(/\b(?:today|tonight|this (?:morning|afternoon|evening))\b/);
    if (m) return { date: ymd(base), spans: spanOf(m) };
    m = t.match(/\b(last|on|this past|past)?\s*(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
    if (m) {
      const want = WEEKDAYS.indexOf(m[2]);
      let back = (base.getDay() - want + 7) % 7;
      if (back === 0 && m[1] && m[1] !== "on") back = 7;
      return { date: ymd(addDays(base, -back)), spans: spanOf(m) };
    }
    const dayMonth = t.match(new RegExp(`\\b(?:on\\s+)?(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE}\\b`));
    const monthDay = t.match(new RegExp(`\\b(?:on\\s+)?${MONTH_RE}\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\b`));
    const dm = dayMonth ? { day: +dayMonth[1], month: MONTHS[dayMonth[2]], m: dayMonth } : monthDay ? { day: +monthDay[2], month: MONTHS[monthDay[1]], m: monthDay } : null;
    if (dm && dm.day >= 1 && dm.day <= 31) {
      let d = new Date(base.getFullYear(), dm.month - 1, dm.day);
      if (d.getMonth() === dm.month - 1) {
        if (!notFuture(d)) d = new Date(base.getFullYear() - 1, dm.month - 1, dm.day);
        return { date: ymd(d), spans: spanOf(dm.m) };
      }
    }
    m = t.match(/\b(?:on\s+)?the\s+(\d{1,2})(?:st|nd|rd|th)\b/);
    if (m && +m[1] >= 1 && +m[1] <= 31) {
      const day = +m[1];
      let d = new Date(base.getFullYear(), base.getMonth(), day);
      if (d.getMonth() !== base.getMonth() || !notFuture(d)) d = new Date(base.getFullYear(), base.getMonth() - 1, day);
      if (d.getDate() === day) return { date: ymd(d), spans: spanOf(m) };
    }
    return { date: null, spans: [] };
  }
  var PAY_WITH = /* @__PURE__ */ new Set(["card", "cash", "credit", "debit", "eftpos", "bank", "transfer", "phone", "paypal", "apple", "google", "visa", "mastercard"]);
  var STOP_AFTER_NAME = /* @__PURE__ */ new Set(["and", "&", ",", "me", "us"]);
  var BACK_REFERENCE = /^(?:both of (?:them|us)|them both|both|them|the two of (?:them|us)|those two|the both of them)\b/;
  function findPeople(t, ctx) {
    const spans = [];
    const unknownNames = [];
    const guesses = [];
    const cap = (w) => w[0].toUpperCase() + w.slice(1);
    const me = ctx.meId;
    const others = ctx.members.filter((m2) => m2.id !== me);
    const everyone = ctx.members.map((m2) => m2.id);
    if (!others.length) return { split: null, paidBy: null, unknownNames, guesses, spans };
    const who = (word, afterFor = false) => {
      var _a, _b;
      const w = word.replace(/'s$/, "");
      if (["me", "myself", "i"].includes(w)) return me;
      if (w.length < 2) return null;
      const { id } = readName(w, others);
      const name = (_b = (_a = others.find((m2) => m2.id === id)) == null ? void 0 : _a.name) != null ? _b : "";
      if (!id || isFirstName(w, name)) return id;
      return isThing(w) || afterFor && !nearlySame(w, name) ? null : id;
    };
    const guess = (word, role, onlyIfClose = false, surelyPerson = false) => {
      const w = word.replace(/'s$/, "");
      if (w.length < 2 || FILLER.has(w) || PAY_WITH.has(w) || !/^[a-z']+$/.test(w)) return false;
      const read = readName(w, others);
      if (isThing(w) && !(surelyPerson && read.close) && !(surelyPerson && read.id)) return false;
      if (onlyIfClose && !read.close) return false;
      const options = read.suggestions.length ? read.suggestions : read.id ? [read.id] : [];
      if (!options.length) return false;
      unknownNames.push(cap(w));
      guesses.push({ heard: cap(w), role, options });
      return true;
    };
    let split = null;
    let paidBy = null;
    let m = t.match(/\bpaid by ([a-z']+)/);
    if (m && who(m[1])) {
      paidBy = who(m[1]);
      spans.push({ start: m.index, end: m.index + m[0].length });
    } else if (m && guess(m[1], "paidBy", false, true)) {
      spans.push({ start: m.index, end: m.index + m[0].length });
    } else {
      for (const pm of t.matchAll(/\b([a-z']+) (?:paid|bought it|got it|covered it)\b/g)) {
        const id = who(pm[1]);
        if (id) {
          paidBy = id;
          spans.push({ start: pm.index, end: pm.index + pm[0].length });
          break;
        }
      }
    }
    m = t.match(/\b(?:(?:split|shared?|splitting|halves)\s+)?(?:it\s+)?(?:with|between|among(?:st)?|for)\s+(?:everyone|everybody|all of us|all|the (?:whole )?house|the housemates|all the housemates)\b/);
    if (m) {
      split = everyone;
      spans.push({ start: m.index, end: m.index + m[0].length });
    } else {
      const readList = (toks, firstIsName, strict) => {
        var _a;
        const ids = [];
        const unknown = [];
        let used = 0;
        const back = toks.slice(0, 4).join(" ").match(BACK_REFERENCE);
        if (back) {
          used = back[0].split(/\s+/).length;
          return { ids, unknown, used, back: /\bus\b/.test(back[0]) ? "us" : "them" };
        }
        for (let k = 0; k < toks.length; k++) {
          const raw = toks[k];
          const word = raw.replace(/[,.;!?]+$/, "");
          if (STOP_AFTER_NAME.has(word) && (word !== "me" || k > 0)) {
            if (word === "me" || word === "us") ids.push(me != null ? me : "");
            used = k + 1;
            if (raw !== word) break;
            continue;
          }
          const id = who(word, strict);
          if (id) ids.push(id);
          else if (k === 0 && firstIsName || k > 0 && STOP_AFTER_NAME.has((_a = toks[k - 1]) == null ? void 0 : _a.replace(/[,.;!?]+$/, ""))) {
            if (!guess(word, "split", strict || k > 0, k === 0 && firstIsName && !strict)) break;
            unknown.push(word);
          } else break;
          used = k + 1;
          if (raw !== word) break;
        }
        return { ids: ids.filter(Boolean), unknown, used, back: null };
      };
      let forIds = [];
      for (const f of t.matchAll(/\bfor\s+/g)) {
        const toks = t.slice(f.index + f[0].length).split(/\s+/);
        const r = readList(toks, true, true);
        if (!r.ids.length && !r.unknown.length) continue;
        forIds = r.ids;
        spans.push({ start: f.index, end: f.index + f[0].length + toks.slice(0, r.used).join(" ").length });
        break;
      }
      const cue = /\b(?:(split|shared?|splitting|halves)\s+)?(?:it\s+)?(with|between|among(?:st)?)\s+/g;
      let c;
      while (c = cue.exec(t)) {
        const toks = t.slice(c.index + c[0].length).split(/\s+/);
        const r = readList(toks, !!c[1], false);
        if (r.back) {
          if (!forIds.length) continue;
          split = [.../* @__PURE__ */ new Set([...r.back === "us" ? [me != null ? me : ""] : [], ...forIds])].filter(Boolean);
        } else {
          const said = r.ids;
          if (!said.length && !r.unknown.length) continue;
          split = [.../* @__PURE__ */ new Set([...c[2] === "with" || said.includes(me != null ? me : "") ? [me != null ? me : ""] : [], ...said])].filter(Boolean);
        }
        spans.push({ start: c.index, end: c.index + c[0].length + toks.slice(0, r.used).join(" ").length });
        break;
      }
      if (!split && forIds.length) split = [...new Set(forIds)];
      if (!split) {
        const s = t.match(/\b(?:split(?: it)?(?: evenly| equally)?|shared|halves|house cost)\b/);
        if (s) {
          split = everyone;
          spans.push({ start: s.index, end: s.index + s[0].length });
        }
      }
    }
    if (split && split.length < 2) split = null;
    if (paidBy && paidBy !== me && !split) split = everyone;
    return { split, paidBy, unknownNames, guesses, spans };
  }
  var bump = (s, category, score) => {
    var _a;
    return s.set(category, Math.max((_a = s.get(category)) != null ? _a : 0, score));
  };
  function historyMatch(itemText, history) {
    const said = plain(itemText);
    if (said.length < 3) return null;
    let best = null;
    for (const h of history) {
      const name = plain(h.name);
      if (name.length < 3) continue;
      let score = 0;
      if (name === said) score = 90;
      else if (said.includes(name) || name.includes(said)) score = 80;
      else if (similarity(said, name) >= 0.9) score = 75;
      if (score && (!best || score > best.score || score === best.score && h.count > best.entry.count)) best = { entry: h, score };
    }
    return best;
  }
  function parseSpokenCost(sentence, ctx) {
    var _a, _b, _c, _d;
    ctx = {
      ...ctx,
      history: ((_a = ctx.history) != null ? _a : []).filter(
        (h) => h && typeof h.name === "string" && h.name.trim().length >= COST_NAME_MIN && COST_CATEGORIES.includes(h.category)
      )
    };
    const t = tidy(String(sentence != null ? sentence : "").slice(0, MAX_SENTENCE));
    const notes = [];
    const blank = (text, spans) => spans.reduce((acc, sp) => acc.slice(0, sp.start) + " ".repeat(sp.end - sp.start) + acc.slice(sp.end), text);
    const said = findMoney(t);
    const date = findDate(blank(t, said.spans), ctx.today);
    const amount = said.amount !== null ? said : findPlainNumber(blank(t, date.spans));
    notes.push(...amount.notes);
    const people = findPeople(t, ctx);
    let rest = t;
    for (const s of [...amount.spans, ...date.spans, ...people.spans].sort((a, b) => b.start - a.start)) {
      rest = rest.slice(0, s.start) + " | " + rest.slice(s.end);
    }
    const scores = /* @__PURE__ */ new Map();
    let spokenLabel = null;
    let labelCued = false;
    for (const [re, category2, label] of CATEGORY_NAMES) {
      const m = rest.match(re);
      if (!m) continue;
      bump(scores, category2, 100);
      spokenLabel = label;
      labelCued = /\b(?:category|as|under|in)\s*(?:is\s*)?$/.test(rest.slice(0, m.index).replace(/[|\s]+$/, " ").trimEnd() + " ");
      rest = rest.slice(0, m.index) + " | " + rest.slice(m.index + m[0].length);
      break;
    }
    const found = storeInText(rest);
    const store = (found == null ? void 0 : found.name) ? found : null;
    const placeCategory = found && !found.name ? found.category : null;
    const words = rest.replace(/[|,.;!?]/g, " ").split(/\s+/).filter((w) => w && !FILLER.has(w) && !/^[\d.,$+-]+$/.test(w));
    const itemText = words.join(" ");
    const bare = (w) => w.replace(/'/g, "");
    const storeWords = new Set((store == null ? void 0 : store.name) ? store.name.toLowerCase().split(/[\s-]+/).map(bare) : []);
    const isStoreWord = (w) => storeWords.has(bare(w)) || w === "7-eleven" || !!storeInText(w);
    const itemOnly = store ? words.filter((w) => !isStoreWord(w)).join(" ") : itemText;
    const past = historyMatch(itemText, ctx.history);
    if (past) bump(scores, past.entry.category, past.score);
    const servo = (store == null ? void 0 : store.category) === "private_transport";
    const gas = /\bgas\b/.test(itemText);
    const carWords = /\b(?:station|tank|car|fill(?:ed)? up|servo)\b/.test(t);
    if (gas && (servo || carWords)) bump(scores, "private_transport", 85);
    else if (gas && !store) {
      bump(scores, "private_transport", 60);
      bump(scores, "utilities", 55);
    }
    const spoken = (_c = (_b = SPOKEN_WORDS.find(([re]) => re.test(itemOnly))) == null ? void 0 : _b[1]) != null ? _c : null;
    const keyword = (_d = spoken != null ? spoken : placeCategory) != null ? _d : itemOnly ? keywordCategory(itemOnly) : null;
    if (store && keyword) {
      if (servo && keyword !== "private_transport") bump(scores, keyword === "eating_out" ? "eating_out" : "groceries", 80);
      else if (store.category === "groceries" && (keyword === "eating_out" || keyword === "shopping")) bump(scores, "groceries", 80);
      else if (store.category === "eating_out" && keyword === "groceries") bump(scores, "eating_out", 80);
      else bump(scores, keyword, 80);
    } else if (store) bump(scores, store.category, 78);
    else if (keyword) bump(scores, keyword, 72);
    const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
    const [top, second] = ranked;
    const sure = !!top && top[1] >= 70 && (!second || second[1] <= top[1] - 10);
    const category = sure ? top[0] : null;
    const categoryChoices = sure ? [] : likelyCategories(ranked.map(([c]) => c), ctx.history);
    const samePast = past && past.score >= 90;
    let name;
    if (samePast) name = past.entry.name;
    else if (store == null ? void 0 : store.name) {
      const what = itemOnly || (spokenLabel && !labelCued && !spokenLabel.includes(" ") ? spokenLabel.toLowerCase() : "");
      name = what ? `${store.name} ${what}` : store.category === "private_transport" ? `${store.name} fuel` : store.name;
    } else if (itemText) name = itemText[0].toUpperCase() + itemText.slice(1);
    else name = spokenLabel;
    if (name && !samePast) name = keepCapitals(name, String(sentence != null ? sentence : ""));
    name = name ? fitName(name) : null;
    if (amount.amount === null) notes.unshift("I didn\u2019t catch an amount.");
    return {
      name,
      amount: amount.amount,
      category,
      categoryChoices,
      date: date.date,
      split: people.split,
      paidBy: people.paidBy,
      unknownNames: people.unknownNames,
      nameGuesses: people.guesses,
      notes
    };
  }
  function likelyCategories(fromSentence, history) {
    var _a;
    const byUse = /* @__PURE__ */ new Map();
    for (const h of history) byUse.set(h.category, ((_a = byUse.get(h.category)) != null ? _a : 0) + h.count);
    const habits = [...byUse.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
    const out = [];
    for (const c of [...fromSentence, ...habits, "groceries", "eating_out", "shopping", "private_transport"]) {
      if (c !== "other" && !out.includes(c)) out.push(c);
      if (out.length === 3) break;
    }
    return out;
  }
  function keepCapitals(name, sentence) {
    const capitals = /* @__PURE__ */ new Map();
    sentence.split(/\s+/).slice(1).map((w) => w.replace(/^[^\p{L}\d]+|[^\p{L}\d']+$/gu, "")).filter((w) => /^\p{Lu}/u.test(w)).forEach((w) => capitals.set(w.toLowerCase(), w));
    return name.split(" ").map((w, i) => i > 0 && capitals.get(w) ? capitals.get(w) : w).join(" ");
  }
  function fitName(raw) {
    let name = raw.replace(/\s+/g, " ").trim();
    if (name.length > COST_NAME_MAX) {
      const cut = name.slice(0, COST_NAME_MAX + 1);
      const space = cut.lastIndexOf(" ");
      name = (space >= 8 ? cut.slice(0, space) : name.slice(0, COST_NAME_MAX)).trim();
    }
    return name.length >= COST_NAME_MIN ? name : null;
  }

  // src/modules/siri/spokenBill.ts
  var HOW_OFTEN = [
    { frequency: "weekly", words: /\b(weekly|(every|each|a|per|one) week)\b/i },
    { frequency: "yearly", words: /\b(yearly|annually|annual|per annum|(every|each|a|per|one) year)\b/i },
    { frequency: "monthly", words: /\b(monthly|(every|each|a|per|one) month)\b/i }
  ];
  var OTHER_EVERY = /\b((every|each)\s+(\d+|two|three|four|five|six|other)\s+(weeks?|months?|years?)|fortnightly|(every|each|a|per)\s+fortnight|quarterly)\b/gi;
  var FILLER2 = /\b(bills?|due|starting|starts|start|beginning|repeating|recurring|every|my|pay|paying)\b/gi;
  var ORDINAL_WORDS = {
    first: 1,
    second: 2,
    third: 3,
    fourth: 4,
    fifth: 5,
    sixth: 6,
    seventh: 7,
    eighth: 8,
    ninth: 9,
    tenth: 10,
    fifteenth: 15,
    twentieth: 20,
    thirtieth: 30
  };
  var DAY_OF_MONTH = new RegExp(
    `\\b(?:on\\s+)?(?:the\\s+)?(?:(\\d{1,2})(?:st|nd|rd|th)|(${Object.keys(ORDINAL_WORDS).join("|")}))\\b(?:\\s+of\\s+(?:the\\s+|every\\s+|each\\s+)?month)?`,
    "i"
  );
  var NOT_NAME = new Set(
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand grand k point and dollar dollars bucks buck cents cent aud today tomorrow yesterday tonight on the next this coming monday tuesday wednesday thursday friday saturday sunday week month year at for of a an to is it's its per from in with about around roughly costs cost paid which that it".split(" ")
  );
  var MAX_NAME = 20;
  function ymd2(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  function fromYmd(s) {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }
  function nextDue(date, frequency, today) {
    let d = fromYmd(date);
    for (let i = 0; ymd2(d) < today && i < 60; i++) {
      if (frequency === "weekly") d.setDate(d.getDate() + 7);
      else {
        const day = fromYmd(date).getDate();
        d = new Date(d.getFullYear(), d.getMonth() + 1, 1);
        d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
      }
    }
    return ymd2(d);
  }
  function tidyName(name) {
    let n = name.replace(/\s+/g, " ").trim();
    if (n.length > MAX_NAME) {
      const cut = n.slice(0, MAX_NAME + 1).lastIndexOf(" ");
      n = (cut > 2 ? n.slice(0, cut) : n.slice(0, MAX_NAME)).trim();
    }
    return n ? n[0].toUpperCase() + n.slice(1) : "";
  }
  function nameFromWords(text, guess) {
    var _a;
    const runs = [[]];
    for (const raw of text.split(/\s+/)) {
      const w = raw.replace(/[.,!?]+$/, "");
      const plain2 = /^[a-z][a-z'&-]*$/i.test(w) && !NOT_NAME.has(w.toLowerCase());
      if (plain2) runs[runs.length - 1].push(w);
      else if (runs[runs.length - 1].length) runs.push([]);
    }
    const words = runs.filter((r) => r.length);
    if (!words.length) return guess;
    const first = (_a = guess.split(" ")[0]) == null ? void 0 : _a.toLowerCase();
    const withGuess = words.find((r) => r.some((w) => w.toLowerCase() === first));
    const best = withGuess != null ? withGuess : words.reduce((a, b) => b.length > a.length ? b : a);
    return best.join(" ");
  }
  function parseSpokenBill(sentence, now = /* @__PURE__ */ new Date()) {
    var _a, _b;
    let text = sentence.trim().replace(OTHER_EVERY, " ");
    let frequency = "monthly";
    for (const h of HOW_OFTEN) {
      if (h.words.test(text)) {
        frequency = h.frequency;
        text = text.replace(h.words, " ");
        break;
      }
    }
    text = text.replace(FILLER2, " ");
    const today = ymd2(now);
    let dayOfMonth = null;
    const dm = DAY_OF_MONTH.exec(text);
    if (dm) {
      const day = dm[1] ? Number(dm[1]) : ORDINAL_WORDS[dm[2].toLowerCase()];
      if (day >= 1 && day <= 31) {
        const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
        dayOfMonth = nextDue(ymd2(new Date(now.getFullYear(), now.getMonth(), Math.min(day, last))), "monthly", today);
        text = text.replace(dm[0], " ");
      }
    }
    text = text.replace(/\s+/g, " ").trim();
    const heard = parseSpokenCost(text, { today: now, meId: null, members: [], history: [] });
    const said = dayOfMonth != null ? dayOfMonth : heard.date ? nextDue(heard.date, frequency, today) : today;
    return {
      name: tidyName(nameFromWords(text, (_a = heard.name) != null ? _a : "")),
      amount: heard.amount,
      category: (_b = heard.category) != null ? _b : "",
      startDate: said,
      frequency
    };
  }

  // src/modules/siri/readerEntry.ts
  var g = globalThis;
  g.ozsaveReadCost = (sentence, contextJson) => {
    var _a, _b, _c;
    const ctx = JSON.parse(contextJson || "{}");
    return JSON.stringify(
      parseSpokenCost(sentence, {
        today: /* @__PURE__ */ new Date(),
        meId: (_a = ctx.meId) != null ? _a : null,
        members: (_b = ctx.members) != null ? _b : [],
        history: (_c = ctx.history) != null ? _c : []
      })
    );
  };
  g.ozsaveReadBill = (sentence) => JSON.stringify(parseSpokenBill(sentence, /* @__PURE__ */ new Date()));
})();
