// Helpers shared by the guest page and the staff page.
export const $ = (id) => document.getElementById(id);
export const rs = (n) => "Rs. " + Number(n).toLocaleString("en-IN");
export const sum = (lines) => lines.reduce((s, l) => s + l.price * l.qty, 0);
export const count = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
export const newId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

// h("button", { class: "main", onclick: fn }, "Text") makes an element. Text is never read as HTML.
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === false || v == null) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
  return el;
}
export async function api(path, { method = "GET", data, file } = {}) {
  let res;
  try {
    res = await fetch("/api/" + path, { method, body: file || (data && JSON.stringify(data)), headers: data ? { "content-type": "application/json" } : {}, signal: AbortSignal.timeout?.(file ? 60000 : 15000) });
  } catch { throw Object.assign(new Error("No internet. Check the connection and try again."), { status: 0 }); }
  const out = await res.json().catch(() => ({ error: "Something went wrong. Please try again." }));
  if (!res.ok) throw Object.assign(new Error(out.error), { status: res.status });
  return out;
}

// Live updates. If the network blocks live connections, asks every few seconds instead.
export function live(path, readPath, onmessage, onstate) {
  let ws, wait = 1000, up = false, last = 0;
  const got = (data) => { last = Date.now(); onmessage(data); };
  const connect = () => {
    ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/${path}`);
    ws.onopen = () => { up = true; wait = 1000; onstate(true); };
    ws.onmessage = (e) => { last = Date.now(); if (e.data !== "pong") got(JSON.parse(e.data)); };
    ws.onclose = (e) => {
      up = false;
      if (e.code === 4001) return location.reload();
      setTimeout(ask, 300); // says "Not connected" at once if the internet is gone
      setTimeout(connect, wait); wait = Math.min(wait * 2, 15000);
    };
  };
  const ask = () => api(readPath).then((d) => { got(d); onstate(true); }, (e) => { if (e.status === 401) location.reload(); onstate(false); });
  connect();
  setInterval(() => {
    if (!up) return document.hidden && path.startsWith("t/") ? null : ask();
    if (Date.now() - last > 30000) { up = false; ws.close(); return ask(); } // the line went dead without saying so
    if (Date.now() - last > 12000) ws.send("ping");
  }, 6000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) ask(); });
  addEventListener("offline", () => onstate(false)); addEventListener("online", ask);
}

let timer;
export function say(message) {
  document.querySelector(".say")?.remove();
  const box = h("div", { class: "say", role: "status" }, message);
  (document.querySelector("dialog[open]") || document.body).append(box); // an open dialog covers the page
  clearTimeout(timer); timer = setTimeout(() => box.remove(), 5000);
}
export function sheet(...kids) {
  const d = $("sheet");
  d.replaceChildren(...kids.flat().filter(Boolean));
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}
export const closeSheet = () => $("sheet").close();

const NS = "http://www.w3.org/2000/svg";
const ART = [[/jhol/i, "jhol"], [/momo/i, "momo"], [/thukpa/i, "thukpa"], [/chowmein|noodle/i, "noodles"], [/rice/i, "rice"], [/khaja|set/i, "khaja"], [/pizza/i, "pizza"], [/burger/i, "burger"], [/dog/i, "hotdog"],
  [/non-?veg stick/i, "meatstick"], [/stick/i, "vegstick"], [/non-?veg|chicken|buff/i, "chilli"], [/snack/i, "snack"], [/breakfast/i, "breakfast"], [/tea|coffee/i, "tea"], [/cold|drink/i, "cold"], [/lassi/i, "lassi"], [/tongba/i, "tongba"], [/beer/i, "beer"], [/wine/i, "wine"], [/hukka|hookah/i, "hukka"]];
export function art(category) {
  const svg = document.createElementNS(NS, "svg"), use = document.createElementNS(NS, "use");
  use.setAttribute("href", "/art.svg#" + (ART.find(([r]) => r.test(category))?.[1] || "momo"));
  svg.setAttribute("aria-hidden", "true"); svg.setAttribute("class", "art"); svg.append(use);
  return svg;
}
export const KIND = { v: "Veg", e: "Egg", n: "Non-veg" };
export const kindTag = (k) => KIND[k] ? h("span", { class: "kind " + k }, KIND[k]) : null;

// The menu with + and − buttons. cart is a Map of dish id -> quantity.
export function menuList(items, cart, onchange) {
  const groups = new Map();
  for (const i of items) groups.set(i.category, [...(groups.get(i.category) || []), i]);
  return [...groups].map(([category, list]) => h("section", { class: "group" },
    h("div", { class: "banner" }, h("h2", {}, category), art(category)),
    h("div", { class: "dishes" }, list.map((item) => {
      const box = h("div", { class: "qty" });
      const draw = (focus) => {
        const q = cart.get(item.id) || 0, set = (v, which) => { v ? cart.set(item.id, v) : cart.delete(item.id); draw(which); onchange(); };
        const minus = h("button", { type: "button", "aria-label": "Remove one " + item.name, onclick: () => set(q - 1, "minus") }, "−");
        const plus = h("button", { type: "button", class: "main", "aria-label": "Add " + item.name, disabled: q >= 50, onclick: () => set(q + 1, "plus") }, "+");
        box.replaceChildren(...(!item.available ? [h("span", { class: "soft" }, "Finished today")] : q ? [minus, h("b", { class: "num" }, String(q)), plus] : [plus]));
        if (focus) (focus === "minus" && q ? minus : plus).focus({ preventScroll: true });
      };
      draw();
      return h("article", { class: "dish" + (item.photo ? " has-photo" : "") + (item.available ? "" : " out") },
        item.photo ? h("img", { src: `/api/photo/${item.id}?v=${item.photo}`, alt: "", loading: "lazy", width: 448, height: 336 }) : null,
        h("div", { class: "what" }, h("h3", {}, item.name, kindTag(item.kind)), item.description && h("p", { class: "soft" }, item.description), h("p", { class: "price num" }, rs(item.price))), box);
    }))));
}
export const line = (l, price = true) => h("li", {}, h("b", { class: "num" }, l.qty + " ×"), h("span", {}, l.name), price && h("span", { class: "num" }, rs(l.price * l.qty)));
export const total = (label, n) => h("div", { class: "total" }, h("span", {}, label), h("span", { class: "num" }, rs(n)));
export const when = (t) => new Date(t).toLocaleString("en-GB", { timeZone: "Asia/Kathmandu", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
// Why a guest calls the waiter, and how far along it is.
export const CALL = { help: "Need help", water: "Water", cutlery: "Cutlery", bill: "Bring the bill" };
export const METHOD = { cash: "Cash", qr: "QR payment", card: "Card" };
export const methodName = (m) => METHOD[m] || "Not recorded";
// Subtotal, discount and tax show only when there is one.
export const sums = (v) => { const row = (label, n) => h("div", { class: "sums" }, h("span", {}, label), h("span", { class: "num" }, n));
  return [v.discount || v.tax ? row("Subtotal", rs(v.subtotal)) : null, v.discount ? row("Discount" + (v.percent ? ` (${v.percent}%)` : ""), "− " + rs(v.discount)) : null, v.tax ? row(`Tax (${v.taxRate}%)`, rs(v.tax)) : null, total("Total", v.total)]; };
// The same bill for the guest, the staff and the printer, before and after paying.
export const invoice = (v) => h("div", { class: "invoice" }, h("h2", {}, v.name), v.pan ? h("p", { class: "small" }, "PAN: " + v.pan) : null, v.vat ? h("p", { class: "small" }, "VAT no.: " + v.vat) : null,
  h("div", { class: "meta" }, h("div", {}, h("b", {}, "Bill " + (v.number ?? "")), h("div", {}, when(v.at))), h("b", {}, v.table)),
  h("table", {}, h("thead", {}, h("tr", {}, ["Item", "Qty", "Rate", "Amount"].map((t) => h("th", { scope: "col" }, t)))),
    h("tbody", {}, v.lines.map((l) => h("tr", {}, h("td", {}, l.name), h("td", { class: "num" }, String(l.qty)), h("td", { class: "num" }, l.price.toLocaleString("en-IN")), h("td", { class: "num" }, (l.price * l.qty).toLocaleString("en-IN")))))),
  sums(v), h("p", { class: "paid" }, v.paid ? `Paid by ${(METHOD[v.method] || "").replace("Cash", "cash").replace("Card", "card")}. Dhanyabaad!` : "Not paid yet"),
  h("p", { class: "small" }, "This is not a tax invoice."));
// The browser's own print window can also save a PDF. The title becomes the file name.
export function printBill(v) {
  const t = document.title, paper = h("div", { class: "printing" }, invoice(v));
  document.querySelector(".printing")?.remove(); document.body.append(paper); document.title = `Bill ${v.number ?? ""} ${v.table}`;
  addEventListener("afterprint", () => { paper.remove(); document.title = t; }, { once: true });
  print();
}
