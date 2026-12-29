import { $, h, rs, sum, api, live, say, sheet, closeSheet, menuList, line, total, invoice, newId, art } from "/common.js";

const token = new URLSearchParams(location.search).get("t"), key = "guest:" + token;
const load = () => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } };
const saved = load(), cart = new Map(saved.cart || []);
let mine = saved.mine || [], orderId = saved.orderId || newId(), menu = { items: [] }, view = null, billOpen = false, seen = null;
const save = () => { try { localStorage.setItem(key, JSON.stringify({ cart: [...cart], mine, orderId })); } catch {} };
const STATUS = { new: "Waiting for staff", cooking: "Being prepared", served: "Served" };
$("sheet").addEventListener("close", () => { billOpen = false; });

/* ---------- menu ---------- */
function drawMenu() {
  const words = $("find").value.trim().toLowerCase(), veg = $("veg").checked;
  const shown = menu.items.filter((i) => (!veg || i.kind === "v") && (!words || (i.name + " " + i.category).toLowerCase().includes(words)));
  $("menu").replaceChildren(...(shown.length ? menuList(shown, cart, bar, { ids: true, locked: !token }) : [h("p", { class: "empty", style: "margin-top:20px" }, "No dish matches that. Try another word.")]));
  $("tiles").replaceChildren(...[...new Set(shown.map((i) => i.category))].map((c, n) => h("button", { onclick: () => $("c" + n).scrollIntoView() }, art(c), c)));
}
async function loadMenu() {
  menu = await api("menu");
  $("name").textContent = document.title = menu.name;
  for (const id of cart.keys()) if (!menu.items.some((i) => i.id === id && i.available)) cart.delete(id);
  drawMenu(); if (token) bar();
}
const chosen = () => menu.items.filter((i) => cart.has(i.id)).map((i) => ({ ...i, qty: cart.get(i.id) }));
function bar() {
  save();
  const n = chosen().reduce((s, i) => s + i.qty, 0);
  $("order").disabled = !n || !view?.open; $("order").textContent = n ? `Order ${n}, ${rs(sum(chosen()))}` : "Add dishes";
  $("myBill").textContent = view?.total ? "Bill " + rs(view.total) : "My bill";
}
$("find").oninput = drawMenu; $("veg").onchange = drawMenu;

/* ---------- ordering ---------- */
$("order").onclick = () => {
  const list = chosen(), note = h("input", { maxlength: 200, placeholder: "Less spicy, no onion…" });
  const go = h("button", { class: "main grow", onclick: async () => {
    go.disabled = true; go.textContent = "Sending…";
    try {
      const v = await api(`t/${token}/orders`, { method: "POST", data: { id: orderId, note: note.value, items: list.map((i) => ({ id: i.id, qty: i.qty })) } });
      mine = [...mine, orderId].slice(-20); orderId = newId(); cart.clear(); drawMenu(); update(v); bill();
    } catch (e) {
      go.disabled = false; go.textContent = "Send order";
      if (e.status === 409) { closeSheet(); await loadMenu().catch(() => {}); }
      say(e.message);
    }
  } }, "Send order");
  sheet(h("h2", {}, "Your order"), h("ul", { class: "lines" }, list.map((l) => line(l))), h("label", {}, "Note for the kitchen (optional)", note), total("This order", sum(list)), h("div", { class: "row" }, h("button", { class: "grow", onclick: closeSheet }, "Back"), go));
};
function bill() {
  const list = view.orders.filter((o) => o.status !== "rejected" || mine.includes(o.id));
  sheet(h("h2", {}, "My bill"),
    ...(list.length ? list.map((o) => h("div", { style: "margin-top:10px" }, h("div", { class: "tag " + o.status }, o.status === "rejected" ? "Not accepted: " + o.reason : STATUS[o.status]), h("ul", { class: "lines" }, o.lines.map((l) => line(l))))) : [h("p", { class: "soft", style: "margin:10px 0" }, "Nothing ordered yet.")]),
    total("Total so far", view.total), h("p", { class: "soft", style: "margin-bottom:12px" }, "Orders are added once the staff accept them."),
    h("div", { class: "row" }, h("button", { class: "grow", onclick: closeSheet }, "Back to menu"), view.total ? h("button", { class: "main grow", disabled: view.call === "bill", onclick: () => call("bill") }, view.call === "bill" ? "Bill is coming" : "Ask for the bill") : null));
  billOpen = true;
}
$("myBill").onclick = bill;
async function call(what) {
  try { update(await api(`t/${token}/call`, { method: "POST", data: { what } })); say(what === "bill" ? "We've told the staff you'd like to pay." : "Someone is on the way."); } catch (e) { say(e.message); }
}
$("help2").onclick = () => call("waiter");

/* ---------- live updates ---------- */
async function update(v) {
  const before = seen; view = v; seen = new Map(v.orders.map((o) => [o.id, o.status]));
  $("shut").hidden = v.open; $("help2").disabled = v.call === "waiter"; $("help2").textContent = v.call === "waiter" ? "Staff coming" : "Call staff";
  if (v.menu !== menu.version && menu.items.length) loadMenu().catch(() => {});
  for (const o of v.orders) if (before && mine.includes(o.id) && before.get(o.id) === "new" && o.status !== "new") { navigator.vibrate?.(150); say(o.status === "rejected" ? "Sorry, we can't make this order: " + o.reason : "Your order is accepted. The kitchen is on it!"); }
  bar(); if (billOpen) bill();
  // My orders are gone from the open bill: it was paid. Show the finished bill once.
  const done = mine.filter((id) => !seen.has(id));
  if (done.length) {
    try {
      const paid = await api(`t/${token}/invoice/${done.at(-1)}`);
      mine = mine.filter((id) => !done.includes(id)); save();
      if (paid.total) sheet(invoice(paid), h("button", { class: "main wide", onclick: closeSheet }, "Done"));
    } catch (e) { if (e.status === 404) { mine = mine.filter((id) => !done.includes(id)); save(); } }
  }
}

/* ---------- scanning ---------- */
let stream;
const stop = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; $("camera").hidden = true; $("go").hidden = false; };
const codeIn = (text) => { try { const u = new URL(text); return u.origin === location.origin && u.searchParams.get("t"); } catch { return null; } };
async function reader() {
  if ("BarcodeDetector" in globalThis && (await BarcodeDetector.getSupportedFormats().catch(() => [])).includes("qr_code")) {
    const d = new BarcodeDetector({ formats: ["qr_code"] });
    return async (v) => (await d.detect(v).catch(() => []))[0]?.rawValue;
  }
  if (!globalThis.jsQR) await new Promise((ok, no) => document.head.append(Object.assign(document.createElement("script"), { src: "/jsqr.js", onload: ok, onerror: no })));
  const c = document.createElement("canvas"), x = c.getContext("2d", { willReadFrequently: true });
  return async (v) => { const k = Math.min(1, 640 / v.videoWidth); c.width = v.videoWidth * k; c.height = v.videoHeight * k; x.drawImage(v, 0, 0, c.width, c.height); return jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height)?.data; };
}
$("go").onclick = async () => {
  $("go").disabled = true;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    const v = $("video"), read = await reader();
    v.srcObject = stream; $("camera").hidden = false; $("go").hidden = true; await v.play(); $("help").textContent = "Point the camera at the code.";
    while (stream) {
      const text = v.videoWidth ? await read(v) : null, t = text && codeIn(text);
      if (t) { stop(); location.search = "?t=" + encodeURIComponent(t); return; }
      if (text) $("help").textContent = "That isn't one of our table codes.";
      await new Promise((r) => setTimeout(r, 150));
    }
  } catch { stop(); $("help").textContent = "The camera didn't open. Allow it and try again, or use your phone's own camera app."; }
  finally { $("go").disabled = false; }
};
$("look").onclick = () => { stop(); $("scan").hidden = true; $("shop").hidden = false; };

/* ---------- start ---------- */
(async () => {
  try {
    if (!token) { $("scan").hidden = false; return await loadMenu(); }
    const [t] = await Promise.all([api("t/" + encodeURIComponent(token)), loadMenu()]);
    $("where").textContent = t.table; $("shop").hidden = $("bar").hidden = false;
    update(t);
    live(`t/${token}/live`, "t/" + token, update, (ok) => { $("off").hidden = ok; });
  } catch (e) {
    if (e.status === 404) { $("scan").hidden = false; $("help").textContent = e.message; return loadMenu().catch(() => {}); }
    $("off").hidden = false; $("off").textContent = e.message; setTimeout(() => location.reload(), 5000);
  }
})();
