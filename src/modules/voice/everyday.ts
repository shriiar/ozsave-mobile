// Words that are never a person: everyday words, things people buy, shops, days and numbers. Without this a
// thing can pass for a housemate, because short words sound alike ("gas" for Xawad, "petrol" for Priya).
// A housemate whose real name is one of these (Rose, Bill, Will) is still found, where a person is meant.
import { keywordCategory, storeInText } from "../receipt/localParser";

/** Said in costs all the time. Swapping one for a name would spoil every other sentence it's in. */
export const EVERYDAY = new Set(
  (
    "a an and are all also any as at be been bill bills book both bought bread breakfast brought bus but buy by " +
    "can car cash cheese chicken coffee cost costs day dinner did do dollar dollars drink drinks each eggs else " +
    "equally every fish five food for four friday from fruit fuel gas gave get gift go got groceries had half has " +
    "have he her him his home house how i if in is it just juice last lunch made me meat milk monday money month " +
    "more my need new nine no not now of off on one only or other our out owe owes paid park pay pays petrol " +
    "phone pizza please power put rent rice saturday share shared she shop shopping six so some split spend spent " +
    "sunday ten than that the their them then there they thing things this three thursday ticket tickets to today " +
    "tomorrow tonight too train tuesday two uber us use very want was water we wednesday week went were what when " +
    "who will with yesterday you your " +
    // talking
    "about actually add after again ago another around away back because before being best better big both " +
    "called cheap could does doing done down during earlier early evening evenly ever extra few fifty fill " +
    "filled first full getting going good great had half halves have having here hey into keep kind large last " +
    "late later left let like little long lot made make many maybe medium most much myself next nice night " +
    "nothing okay old once open order ordered over own pack pair per piece plus pretty quick quickly really " +
    "regular right roughly round same second several size small something spending still such sure take taken " +
    "taking tell thanks these those through total total uh um under until up used using via way well while " +
    "whole without work worth would yeah year years yes " +
    // days, numbers and money
    "afternoon april august december february january july june march may morning november october september " +
    "weekend weekly monthly yearly minute minutes hour hours days weeks months eight eighteen eighty eleven " +
    "fifteen fourteen forty hundred nineteen ninety seven seventeen seventy sixteen sixty thirteen thirty " +
    "thousand twelve twenty zero amount balance bank bucks cent cents charge charged credit debit deposit fee " +
    "fees fine fortnight price refund tax tip transfer " +
    // getting around
    "airport bike cab drive fare ferry flight flights parking private public rego ride road scooter service " +
    "servo station taxi toll tolls tram transport travel trip truck tyre tyres tank van wash " +
    // food and drink
    "apple apples bacon bagel bakery banana bananas bar beans beef beer beers berries biscuits bottle box broccoli " +
    "brunch burger burgers butter cafe cake candy capsicum carrot carrots cereal chili chilli chips chocolate coke " +
    "cookie cookies corn cream cucumber curry deli dessert dip dumplings energy feed fries garlic ginger grapes " +
    "groceries grocery gum ham herbs honey ice jam kebab lamb lemon lemons lettuce lime limes lollies mango mangoes " +
    "meal meals melon mince mushrooms noodles nuts oat oats oil olive onion onions orange oranges pasta peach peas " +
    "pear pears pepper pie pies plum pork potato potatoes prawn prawns ramen roll rolls salad salmon salt sandwich " +
    "sauce sausage sausages snack snacks soda soup spice spices spinach spirits steak strawberries sugar sushi " +
    "sweets takeaway tea toast tofu tomato tomatoes tuna turkey veg vegetables veggies vodka wine wines wrap wraps " +
    "yoghurt yogurt basil biryani chai coriander curries dates dill flour ghee halal hummus kale kombucha lentils masala " +
    "matcha mint miso naan paratha parsley paste protein rosemary samosa sourdough tacos tim tams vegemite weetbix " +
    // home and shopping
    "bags balm bath battery batteries bed bedding belt bin bleach blanket bleach book books bowl broom brush bulb " +
    "cable candle candles card cards case chair charger cleaner cleaning clothes coat couch cover curtain cushion " +
    "desk detergent dishes dress electric electricity fan fire flowers foil fridge furniture garden gear gifts glass " +
    "gloves grill hat heater hose household iron jacket jeans kettle key keys kitchen knife lamp laptop laundry lid " +
    "light lights lip lipstick mat mattress mop mug nappies nail nails net oven pan pans paint paper pants pen pens " +
    "phone pillow pillows plant plants plate plates pot pots printer purse rug screen shampoo sheet sheets shelf " +
    "shirt shirts shoe shoes shorts soap socks sponge sponges suit table tape tissue tissues toaster toilet tools " +
    "contact fryer guitar ink kitty lenses litter marker markers mouse pad pads strings tablet tablets " +
    "toothpaste towel towels toy toys trash tv umbrella vacuum wallet washing watch wood " +
    // health, fun and bills
    "aid appointment barber beach bowling checkup chemist cinema clinic club class concert course cream dentist doctor " +
    "education entertainment event exam eye eyes film fitness fun game games gp gym hair haircut health hospital hotel " +
    "insurance internet internship kids lesson lessons library makeup massage medical medication medicine membership " +
    "mobile movie movies museum music optometrist party payment pet pets pharmacy physio pill pills plan pool pub " +
    "razor rental repair repairs salon school script show ski skin sport sports stamps store streaming subscription " +
    "surgery swim theatre ticket tickets tuition uni utilities utility vet visit vitamin vitamins wifi yoga zoo " +
    "dog cat baby eating out personal care other category"
  ).split(" ")
);

/** Names that are also words: as a name they only count where a person goes ("with Rose", not "rose candle") */
export const NAME_OR_WORD = new Set(
  "amber art bob cole daisy dot drew faith frank grace grant hope iris ivy jack jade joy lily mark max miles pat pearl pip ray rob robin rose ruby sandy sky summer violet wade".split(" ")
);

/** Not a person: an everyday word, something people buy, a shop, or a number */
export function isThing(word: string): boolean {
  const w = word.toLowerCase().replace(/'s$/, "");
  if (EVERYDAY.has(w) || /\d/.test(w)) return true;
  return !!keywordCategory(w) || !!storeInText(w);
}
