// Small helpers used by both pages.
export const $ = (id) => document.getElementById(id);
export const rs = (n) => "Rs. " + Number(n).toLocaleString("en-IN");

// h("button", {class: "gold", onclick: fn}, "Text") -> element. Text is never treated as HTML.
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === false || v == null) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
  return el;
}

export async function api(path, { method = "GET", data, pin } = {}) {
  const headers = {};
  if (data) headers["content-type"] = "application/json";
  if (pin) headers.authorization = "Bearer " + encodeURIComponent(pin);
  let res;
  try {
    res = await fetch("/api/" + path, { method, headers, body: data && JSON.stringify(data) });
  } catch {
    throw Object.assign(new Error("No internet. Check the Wi-Fi and try again."), { status: 0 });
  }
  const out = await res.json().catch(() => ({ error: "Something went wrong. Please try again." }));
  if (!res.ok) throw Object.assign(new Error(out.error), { status: res.status });
  return out;
}

let timer;
export function say(message) {
  document.querySelector(".msg")?.remove();
  const box = h("div", { class: "msg", role: "status" }, message);
  // An open dialog covers the page, so show the message inside it.
  (document.querySelector("dialog[open]") || document.body).append(box);
  clearTimeout(timer);
  timer = setTimeout(() => box.remove(), 4500);
}

const KIND = { v: "Veg", e: "Egg", n: "Non-veg" };

// Menu list with + and − buttons. `cart` is a Map of item id -> quantity.
export function menuList(menu, cart, onchange, anchors) {
  const groups = Map.groupBy ? Map.groupBy(menu, (i) => i.category) : menu.reduce(
    (m, i) => m.set(i.category, [...(m.get(i.category) || []), i]), new Map());
  return [...groups].map(([category, items], n) => h("section", { class: "group" },
    h("h2", { id: anchors ? "c" + n : null }, category),
    items.map((item) => {
      const box = h("div", { class: "qty" });
      const draw = (focus) => {
        const q = cart.get(item.id) || 0;
        const set = (v, which) => { v ? cart.set(item.id, v) : cart.delete(item.id); draw(which); onchange(); };
        const minus = h("button", { type: "button", "aria-label": "Remove one " + item.name, onclick: () => set(q - 1, "minus") }, "−");
        const plus = h("button", { type: "button", class: "gold", "aria-label": "Add " + item.name, disabled: q >= 50, onclick: () => set(q + 1, "plus") }, "+");
        box.replaceChildren(...(!item.available ? [h("span", { class: "soft" }, "Not available")]
          : q ? [minus, h("b", { class: "num" }, String(q)), plus] : [plus]));
        if (focus) (focus === "minus" && q ? minus : plus).focus({ preventScroll: true });
      };
      draw();
      return h("div", { class: "item row" },
        h("div", { class: "grow" }, h("div", { class: "dish" }, item.name, KIND[item.kind] ? h("span", { class: "kind " + item.kind }, KIND[item.kind]) : null),
          item.description && h("div", { class: "soft about" }, item.description), h("div", { class: "price num" }, rs(item.price))),
        item.photo ? h("div", { class: "pic" }, h("img", { src: `/api/photo/${item.id}?v=${item.photo}`, alt: "", loading: "lazy", width: 112, height: 96 }), box) : box);
    })));
}

export const cartTotal = (menu, cart) =>
  menu.reduce((sum, i) => sum + i.price * (cart.get(i.id) || 0), 0);

// Keeps the same id if a send fails, so retrying never doubles the order.
export const newId = () => [...crypto.getRandomValues(new Uint8Array(16))]
  .map((b) => b.toString(16).padStart(2, "0")).join("");
