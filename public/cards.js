// Turns the long list of dishes into boxes. Six big boxes first, then at most six smaller ones, then a card
// with every variant: Momo, then Steam Momo, then Veg / Buff / Chicken. The data comes from the server; this only arranges it.

// The six big pictures guests see first.
export const DOORS = [
  { id: "momo", name: "Momo", pic: "steam-momo", temp: "hot" },
  { id: "noodles", name: "Noodles & Rice", pic: "thukpa", temp: "hot" },
  { id: "pizza", name: "Pizza & Burgers", pic: "pizza", temp: "hot" },
  { id: "snacks", name: "Snacks & Sticks", pic: "leg-piece", temp: "hot" },
  { id: "breakfast", name: "Breakfast & Tea", pic: "tea", temp: "hot" },
  { id: "drinks", name: "Drinks & More", pic: "cold-lemon", temp: "cold" },
];

const MEAT = "Veg|Chicken|Buff|Egg|Mixed|Mix|Mushroom|Cheese";
// door, card name, which dishes belong to it, picture, hot / cold / "" (neither), extras.
// In the pattern, (?<a>) is the first choice (Veg, Buff...) and (?<b>) the second (Small, Large...).
// b: what to call the second choice when a dish doesn't name one. also: other words people search for.
// box: several kinds share one box, so no screen has more than six. short: the variant's name is enough by itself.
const KINDS = [
  ["momo", "Jhol Momo", `^(?<a>${MEAT}) .*Jhol Momo$`, "jhol-momo", "hot", { spicy: true, also: "soup tatto jol" }],
  ["momo", "Steam Momo", `^(?<a>${MEAT}) Steam Momo$`, "steam-momo", "hot", { also: "steamed plain" }],
  ["momo", "Fried Momo", `^(?<a>${MEAT}) Fried Momo$`, "fried-momo", "hot"],
  ["momo", "Kothey Momo", `^(?<a>${MEAT}) Kothey Momo$`, "kothey-momo", "hot", { also: "pan fried" }],
  ["momo", "C-Momo", `^(?<a>${MEAT}) C-Momo$`, "c-momo", "hot", { spicy: true, about: "Chilli momo", also: "chilli chilly" }],

  ["noodles", "Thukpa", `^(?<a>${MEAT}) Thukpa$`, "thukpa", "hot", { about: "Noodle soup", also: "soup noodles" }],
  ["noodles", "Chowmein", `^(?<a>${MEAT}) Chowmein$`, "chowmein", "hot", { also: "noodles" }],
  ["noodles", "Fried Rice", `^(?<a>${MEAT}) Fried Rice$`, "fried-rice", "hot"],
  ["noodles", "Keema Noodles", `^(?<a>${MEAT}) Keema Noodles(?: \\((?<b>.+)\\))?$`, "keema-noodles", "hot", { b: "Full", also: "dry" }],
  ["noodles", "Khaja Set", `^(?<a>${MEAT}) Khaja Set$`, "khaja-set", "", { also: "newari thali plate" }],

  ["pizza", "Pizza", `^(?<a>${MEAT}) Pizza(?: \\((?<b>.+)\\))?$`, "pizza", "hot", { b: "Regular" }],
  ["pizza", "Burger", `^(?<a>${MEAT}) Burger(?: (?<b>with .+))?$`, "chicken-burger-with-cheese", "", { b: "No cheese" }],
  ["pizza", "Hot Dog", `^(?<a>${MEAT}) Hot Dog$`, "hot-dog", ""],
  ["pizza", "Corn Dog", `^(?<a>${MEAT}) Corn Dog$`, "corn-dog", "hot"],

  ["snacks", "Sekuwa", `^(?<a>${MEAT}) Sekuwa$`, "sekuwa", "hot", { spicy: true, about: "Grilled over fire", also: "bbq barbecue" }],
  ["snacks", "Chilly", "^(?<a>Buff|Chicken|Mushroom|Chips) Chilly$", "chilly", "hot", { spicy: true, also: "chilli" }],
  ["snacks", "Sausage Chilly", `^(?<a>${MEAT}) Sausage Chilly$`, "sausage-chilly", "hot", { spicy: true }],
  ["snacks", "Choila", `^(?<a>${MEAT}) Choila$`, "choila", "", { spicy: true }],
  ["snacks", "Sandheko", "^(?<a>.+) Sandheko$", "sandheko", "", { spicy: true, about: "Mixed with spices and lemon", also: "sadeko salad" }],
  ["snacks", "Crispy Chicken", "^Crispy Chicken$", "crispy-chicken", "hot", { also: "fried" }],
  ["snacks", "Drumstick / Lollipop", "^Chicken Drumstick.*\\((?<b>.+)\\)$", "drumstick", "hot"],
  ["snacks", "Chicken Leg Piece", "^Chicken Leg Piece.*\\((?<b>.+)\\)$", "leg-piece", "hot"],
  ["snacks", "Whole Grilled Chicken", "^Whole Grilled Chicken", "grilled-chicken", "hot"],
  ["snacks", "Sausage", `^(?<a>${MEAT}) Sausage \\((?<b>.+)\\)$`, "sausage", "hot", { also: "stick" }],
  ["snacks", "Veg Sticks", "^(?<a>Aalu|Mushroom|Tofu) (?<b>per .+)$", "veg-sticks", "hot", { short: true }],
  ["snacks", "French Fries", "^Finger Chips", "french-fries", "hot", { also: "finger chips potato" }],
  ["snacks", "Aalu Jeera", "^Aalu Jeera$", "aalu-jeera", "hot", { also: "potato" }],
  ["snacks", "Corn", "^Corn \\(", "corn", "hot"],
  ["snacks", "Kaju Fry", "^Kaju Fry$", "kaju", "", { also: "cashew nuts" }],

  ["breakfast", "Tea", "^(?<a>Black|Lemon|Milk) Tea$", "tea", "hot", { drink: true, also: "chiya" }],
  ["breakfast", "Coffee", "^(?<a>Black|Milk) Coffee$", "coffee", "hot", { drink: true }],
  ["breakfast", "Hot Lemon", "^(?<a>Hot Lemon(?: with Honey)?)$", "hot-lemon", "hot", { drink: true }],
  ["breakfast", "Toast", "^(?<a>Plain Toast|Toast with .+)$", "toast", "hot", { also: "bread" }],
  ["breakfast", "Eggs", "^(?<a>Plain Omelette|Egg Boil|Egg Poach)$", "eggs", "hot"],

  ["drinks", "Soft Drinks", "^(?<a>Pepsi|Dew|Slice|Coke|Fanta|Sprite)$", "soft-drinks", "cold", { drink: true, box: "Cold Drinks", short: true, also: "cola soda cold" }],
  ["drinks", "Energy Drinks", "^(?<a>Red Bull|Xtreme)$", "energy-drinks", "cold", { drink: true, box: "Cold Drinks", short: true }],
  ["drinks", "Lassi", "^(?<a>.+) Lassi$", "lassi", "cold", { drink: true, also: "yogurt" }],
  ["drinks", "Cold Lemon", "^Cold Lemon$", "cold-lemon", "cold", { drink: true, box: "Cold Drinks", also: "lemonade" }],
  ["drinks", "Water & Juice", "^(?<a>Mineral Water|Rio)$", "water", "cold", { drink: true, box: "Cold Drinks", short: true }],
  ["drinks", "Tongba", "^Tongba$", "tongba", "hot", { adult: true, about: "Warm millet beer" }],
  ["drinks", "Beer", "^(?<a>Gorkha|Nepal Ice.*|Tuborg)$", "beer", "cold", { adult: true }],
  ["drinks", "Wine", "^(?<a>Big Master|Red Wine|White Wine)$", "wine", "", { adult: true, about: "By the bottle" }],
  ["drinks", "Hukka", "^(?<a>.+) Hukka$", "hukka", "", { adult: true, also: "hookah" }],
].map(([door, name, match, pic, temp, more = {}]) => ({ door, name, match: new RegExp(match, "i"), pic, temp, also: "", about: "", ...more }));

// A dish the owner adds later, which no line above knows, gets a card of its own behind the right picture.
const GUESS = [[/momo/i, "momo", "hot"], [/thukpa|chowmein|noodle|rice|khaja|set/i, "noodles", "hot"], [/pizza|burger|dog/i, "pizza", "hot"],
  [/breakfast|tea|coffee/i, "breakfast", "hot"], [/cold|drink|lassi|juice/i, "drinks", "cold"], [/beer|wine|tongba|hukka|hookah/i, "drinks", ""]];

// Snacks are split like the printed menu, and the long non-veg list again into chicken and buff.
const snackBox = (item) => { const stick = /stick/i.test(item.category), veg = /^veg/i.test(item.category) || (!/^non/i.test(item.category) && item.kind === "v"); const meat = !stick && /^(Chicken|Buff)\b|\bChicken\b/i.exec(item.name); return `${veg ? "Veg" : meat ? meat[1] || "Chicken" : "Non-Veg"} ${stick ? "Sticks" : "Snacks"}`; };
// The picture on the front of a shared box.
const FRONT = { "Chicken Snacks": "crispy-chicken", "Buff Snacks": "sekuwa", "Non-Veg Snacks": "chilly", "Veg Snacks": "sandheko", "Non-Veg Sticks": "sausage", "Veg Sticks": "veg-sticks", "Cold Drinks": "soft-drinks" };

// Shown only after 3 ratings, so one grumpy guest can't decide how a dish looks.
function rated(list) { const n = list.reduce((s, r) => s + (r?.n || 0), 0); return n >= 3 ? { n, mean: list.reduce((s, r) => s + (r?.sum || 0), 0) / n } : null; }

// Each card: { name, door, pic, items }. Each item also has a (the variant), b (the size) and of (its kind: picture, hot or cold, taste).
export function makeCards(items, ratings = []) {
  const stars = new Map(ratings.map(([id, n, sum]) => [id, { n, sum }])), cards = new Map();
  for (const item of items) {
    let of, m;
    for (of of KINDS) if ((m = of.match.exec(item.name))) break;
    if (!m) {
      const [, door, temp] = GUESS.find(([r]) => r.test(item.category + " " + item.name)) || [null, "snacks", ""];
      of = { door, name: item.name, pic: null, temp, also: "", about: "", drink: door === "drinks", own: true };
    }
    const box = of.door === "snacks" ? snackBox(item) : of.box, g = m?.groups || {};
    const key = box || (m ? of.name : "own:" + item.id);
    if (!cards.has(key)) cards.set(key, { key, door: of.door, name: box || of.name, pic: FRONT[box] || of.pic, order: m ? KINDS.indexOf(of) : 1000, items: [] });
    const a = !box ? g.a || "" : of.own || (!g.a && !g.b) ? item.name : of.short ? g.a : [g.a, of.name].filter((x, i) => x && !(i === 0 && box === x + " Snacks")).join(" ");
    cards.get(key).items.push({ ...item, of, a, b: g.b ? (g.b === "pc" ? "1 piece" : g.b[0].toUpperCase() + g.b.slice(1)) : of.b || "", stars: rated([stars.get(item.id)]) });
  }
  for (const c of cards.values()) {
    c.stars = rated(c.items.map((i) => stars.get(i.id)));
    if (c.items.length === 1) c.name = c.items[0].name;
  }
  return [...cards.values()].sort((x, y) => x.order - y.order);
}

/* ---------- search that forgives spelling ---------- */

// Writes a word the way it sounds: "jhol" and "jol", "thukpa" and "tukpa", "aalu" and "alu" come out the same.
const sound = (w) => w.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "").replace(/ph|f/g, "p").replace(/([bcdgjkstz])h/g, "$1").replace(/z/g, "j").replace(/w/g, "v")
  .replace(/ee|y/g, "i").replace(/oo/g, "u").replace(/ck|q/g, "k").replace(/(.)\1+/g, "$1");
const words = (s) => s.split(/[^\p{L}\p{N}]+/u).map(sound).filter(Boolean);
function apart(a, b) { // how many letters differ
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
// 0 = no match; higher is better.
function closeness(typed, word) {
  if (typed === word) return 4;
  if (word.startsWith(typed)) return 3;
  if (typed.length < 4) return 0;
  const room = typed.length >= 7 ? 2 : 1, d = Math.min(apart(typed, word), word.length > typed.length ? apart(typed, word.slice(0, typed.length)) + .5 : 9);
  return d <= room ? 2 - d / 2 : 0;
}
// Other ways people write one dish.
const ALSO = { Xtreme: "extreme extream xtreem", Coke: "coca cola", Dew: "mountain" };
export function search(cards, text) {
  const typed = words(text);
  if (!typed.length) return [];
  const found = [];
  for (const card of cards) {
    for (const item of card.items) {
      const shared = words(`${item.of.also} ${item.of.about} ${item.of.name}`);
      const own = words(`${item.name} ${ALSO[item.name] || ""}`), section = words(item.category);
      let score = 0;
      for (const t of typed) {
        const best = Math.max(0, ...own.map((w) => closeness(t, w)), ...shared.map((w) => closeness(t, w) * .8), ...section.map((w) => closeness(t, w) * .5));
        if (!best) { score = 0; break; }
        score += best;
      }
      if (score) found.push({ card, item, score });
    }
  }
  const top = Math.max(0, ...found.map((f) => f.score));
  return found.filter((f) => f.score >= top * .6).sort((a, b) => b.score - a.score);
}

/* ---------- help me choose ---------- */

// want: { temp: "hot" | "cold", spicy: true | false, veg: true | false | null }. Leaves out alcohol and hukka.
export function suggest(cards, popular, want) {
  const fits = new Map(); // one from each kind, so the three are really different
  for (const item of cards.flatMap((c) => c.items.map((i) => ({ ...i, card: c })))) {
    const { of, card } = item;
    if (!item.available || of.adult || of.temp !== want.temp || (want.temp === "hot" && (of.drink || !!of.spicy !== want.spicy))) continue;
    if (want.veg != null && item.kind !== (want.veg ? "v" : "n")) continue;
    const rank = popular.includes(item.id) ? popular.indexOf(item.id) : 100;
    if (!fits.has(of) || rank < fits.get(of).rank) fits.set(of, { card, item, rank });
  }
  return [...fits.values()].sort((a, b) => a.rank - b.rank);
}
