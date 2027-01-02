import { $, h, rs, sum, count, api, live, say, sheet, closeSheet, menuList, line, total, invoice, newId, art, when, METHOD, KIND, kindTag, CALL, sums, printBill, methodName, logo } from "/common.js";
import { makeCards } from "/cards.js";
import { photoOf } from "/pictures.js";

// Two pages share this file. /staff is the counter laptop, which stays open. /owner asks for the owner's password.
const OWNER = location.pathname.startsWith("/owner");
let board, skew = 0, tab = OWNER ? "sales" : "orders", day = null, known = null, audio, worker, menuItems = [], menuVersion;
const post = (path, data = {}) => api("staff/" + path, { method: "POST", data });
// Runs a button's work: stops double taps and shows any problem.
const act = (fn) => async (e) => { const b = e?.currentTarget; if (b) b.disabled = true; try { await fn(); } catch (err) { say(err.message); } if (b) b.disabled = false; };
const submit = (form, fn) => { form.addEventListener("submit", async (e) => { e.preventDefault(); const b = form.querySelector("button:not([type=button])"); b.disabled = true; try { await fn(Object.fromEntries(new FormData(form))); } catch (err) { say(err.message); } b.disabled = false; }); return form; };
const field = (label, props) => h("label", {}, label, h("input", { required: true, ...props }));
const ask = (title, body, yes, fn) => sheet(h("h2", {}, title), h("p", { class: "soft", style: "margin:8px 0 16px" }, body), h("div", { class: "row" }, h("button", { class: "grow", onclick: closeSheet }, "Back"), h("button", { class: "main grow", onclick: act(async () => { await fn(); closeSheet(); }) }, yes)));

/* ---------- alerts ---------- */
async function alertsOn() { // sound and notifications can only be switched on from a tap
  audio ??= new AudioContext(); audio.onstatechange = () => { $("alerts").hidden = audio.state === "running"; }; // the button comes back if the browser pauses the sound
  await audio.resume(); audio.onstatechange(); chime(); // so they hear that it works
  const awake = () => navigator.wakeLock?.request("screen").catch(() => {});
  awake(); document.addEventListener("visibilitychange", () => { if (!document.hidden) awake(); });
  try { await navigator.serviceWorker.register("/sw.js"); worker = await navigator.serviceWorker.ready; if (await Notification.requestPermission() !== "granted") say("Notifications are off, but this page will still ring."); } catch {}
}
$("alerts").onclick = alertsOn;
function chime() {
  if (!audio) return;
  [[0, 880], [.18, 1175], [.36, 1568]].forEach(([t, f]) => { const w = audio.createOscillator(), g = audio.createGain(), at = audio.currentTime + t; w.frequency.value = f; g.gain.setValueAtTime(.5, at); g.gain.exponentialRampToValueAtTime(.001, at + .5); w.connect(g).connect(audio.destination); w.start(at); w.stop(at + .5); });
}
function ring(title, body, tag) {
  chime(); navigator.vibrate?.([200, 100, 200]);
  if (globalThis.Notification?.permission === "granted") worker?.showNotification(title, { body, tag, icon: "/icon-192.png", requireInteraction: true }).catch(() => {});
  document.querySelector(".ping")?.remove();
  const box = h("button", { class: "ping", role: "alert", onclick: () => { box.remove(); if ($("sheet").open) closeSheet(); open("orders"); } }, h("b", {}, title), h("span", {}, body));
  ($("sheet").open ? $("sheet") : document.body).append(box); setTimeout(() => box.remove(), 8000);
}
const fresh = () => board.tables.flatMap((t) => t.orders).filter((o) => o.status === "new").sort((a, b) => a.at - b.at);
const waited = (at) => Math.max(0, Date.now() - skew - at); // by the server's clock, in case this laptop's is wrong
const callers = () => board.tables.filter((t) => t.call).sort((a, b) => a.call.at - b.call.at);
setInterval(() => { if (board && [...fresh(), ...callers().map((t) => t.call).filter((c) => c.status === "new")].some((o) => waited(o.at) > 20000)) chime(); if (board && tab === "orders") draw(); }, 20000); // keeps ringing until someone answers
setInterval(() => { if (board) drawCalls(); }, 5000);
// Shown above every page, so a call is never missed.
function drawCalls() {
  const left = (c) => { const s = Math.floor(waited(c.at) / 1000); return s < 60 ? `waiting ${Math.floor(s / 5) * 5} sec` : `waiting ${Math.floor(s / 60)} min`; };
  const list = callers(), key = JSON.stringify(list.map((t) => [t.name, t.call, left(t.call)]));
  if ($("calls").dataset.key === key) return; // leave the buttons alone while someone is tapping
  $("calls").dataset.key = key;
  $("calls").replaceChildren(...list.map((t) => h("div", { class: "call row wrap " + t.call.status }, h("span", { class: "grow" }, h("b", {}, `${t.name}: ${CALL[t.call.what]}`), h("small", {}, (t.call.status === "coming" ? "On the way, " : "") + left(t.call))),
    t.call.status === "new" ? h("button", { onclick: act(() => post("calls/" + t.id, { status: "coming" })) }, "On my way") : null, h("button", { class: t.call.status === "new" ? "second" : "", onclick: act(() => post("calls/" + t.id, { status: "done" })) }, "Done"))));
}

function update(b) {
  const now = new Set([...b.tables.flatMap((t) => t.orders.filter((o) => o.status === "new").map((o) => o.id)), ...b.tables.filter((t) => t.call).map((t) => `call${t.id}:${t.call.at}`)]);
  const first = !known, paid = JSON.stringify(board?.today), isNew = (k) => !first && !known.has(k);
  board = b; skew = Date.now() - b.now;
  for (const t of b.tables) {
    for (const o of t.orders) if (o.status === "new" && isNew(o.id)) ring("New order from " + t.name, `${count(o.lines.reduce((s, l) => s + l.qty, 0), "item")}, ${rs(sum(o.lines))}`, o.id);
    if (t.call && isNew(`call${t.id}:${t.call.at}`)) ring(`${t.name}: ${CALL[t.call.what]}`, "A guest is calling the waiter", "call" + t.id);
  }
  known = now; drawCalls();
  $("name").textContent = b.name; $("openBtn").textContent = b.open ? "Taking orders" : "Orders are off";
  if (tab === "orders" || tab === "tables" || (["bills", "sales"].includes(tab) && !day && paid !== JSON.stringify(b.today)) || (tab === "codes" && !document.activeElement?.closest("form"))) draw(); else nav();
}
$("openBtn").onclick = () => ask(board.open ? "Stop taking orders?" : "Start taking orders?", board.open ? "Guests can see the menu but can't order. You can still add orders yourself." : "Guests will be able to order from their phones again.", board.open ? "Stop orders" : "Start orders", () => post("open", { open: !board.open }));

/* ---------- pages ---------- */
const PAGES = { ...(OWNER && { sales: ["Sales", salesPage] }), orders: ["Orders", ordersPage], tables: ["Tables", tablesPage], ...(!OWNER && { bills: ["Paid bills", billsPage] }), menu: ["Menu", menuPage],
  ...(OWNER && { feedback: ["Feedback", feedbackPage], codes: ["QR codes", codesPage], settings: ["Settings", settingsPage] }) };
const hidden = (k) => (k === "feedback" && !board.on.feedback) || (k === "bills" && !board.on.bill);
function nav() {
  const n = fresh().length; document.title = (n ? `(${n}) ` : "") + (OWNER ? "Owner" : "Counter");
  $("nav").replaceChildren(...Object.entries(PAGES).filter(([k]) => !hidden(k)).map(([k, [label]]) => h("button", { "aria-current": tab === k ? "page" : null, onclick: () => open(k) }, h("span", {}, label, k === "orders" && n ? h("span", { class: "badge" }, String(n)) : null))),
    OWNER ? "" : h("a", { class: "btn", href: "/owner", target: "_blank" }, "Owner")); // a new tab, so the counter keeps ringing
}
function open(k) { tab = k; day = null; draw(); scrollTo(0, 0); }
function draw() { if (hidden(tab)) tab = "orders"; nav(); const on = tab; Promise.resolve(PAGES[tab][1]()).then((kids) => kids && tab === on && $("work").replaceChildren(...kids.flat().filter(Boolean)), (e) => say(e.message)); }

const ago = (t) => { const m = Math.floor(waited(t) / 60000); return h("span", { class: m >= 15 ? "late" : "soft" }, m < 1 ? "just now" : m + " min"); };
function ordersPage() {
  const cooking = board.tables.flatMap((t) => t.orders).filter((o) => o.status === "cooking").sort((a, b) => a.at - b.at), billing = board.on.bill, busy = board.tables.filter((t) => billing ? t.bill : t.orders.some((o) => o.status !== "new"));
  const card = (o) => h("article", { class: "card" + (o.status === "new" ? " new" : "") }, h("div", { class: "row" }, h("h3", { class: "grow" }, o.table), o.status === "new" ? h("b", { class: "num" }, rs(sum(o.lines))) : null, ago(o.at)),
    h("ul", { class: "lines" }, o.lines.map((l) => line(l, false))), o.note && h("p", { class: "note" }, o.note),
    o.status === "new" ? h("div", { class: "row" }, h("button", { class: "main grow", onclick: act(() => post("orders/" + o.id, { status: "cooking" })) }, "Accept"), h("button", { class: "quiet", onclick: () => reject(o) }, "Reject")) : h("button", { class: "wide", onclick: act(() => post("orders/" + o.id, { status: "served" })) }, "Served"));
  const col = (title, list, none) => h("section", { class: "col" }, h("h2", {}, title), h("div", { class: "gap" }, list.length ? list : h("p", { class: "empty" }, none)));
  return [h("div", { class: "board" }, col("New orders", fresh().map(card), "Waiting for the next order"), col("In the kitchen", cooking.map(card), "Nothing to cook right now"),
      col(billing ? "Bills" : "Tables in use", busy.map((t) => h("article", { class: "card" }, h("div", { class: "row" }, h("h3", { class: "grow" }, t.name), billing ? h("b", { class: "num", style: "font-size:1.2rem" }, rs(t.total)) : null), h("div", { class: "row", style: "margin-top:12px" }, h("button", { class: "grow", onclick: () => showTable(t.id) }, billing ? "See bill" : "See orders"), h("button", { class: "main grow", onclick: () => pay(t.id) }, billing ? "Paid" : "Finish")))), billing ? "Accepted orders show up here as bills" : "Tables with accepted orders show up here"))];
}
function reject(o) {
  const why = h("input", { maxlength: 120, placeholder: "Or type a reason", "aria-label": "Reason" });
  const send = (r) => act(async () => { const reason = r ?? why.value.trim(); if (!reason) return why.focus(); await post("orders/" + o.id, { status: "rejected", reason }); closeSheet(); });
  sheet(h("h2", {}, `Reject ${o.table}'s order?`), h("p", { class: "soft", style: "margin:4px 0 12px" }, "The guest will see the reason."), h("div", { class: "gap" }, ["This dish is finished", "The kitchen is closed", "We are too busy right now"].map((r) => h("button", { onclick: send(r) }, r)), why, h("div", { class: "row" }, h("button", { class: "grow", onclick: closeSheet }, "Back"), h("button", { class: "main grow", onclick: send() }, "Reject order"))));
}

/* ---------- tables and bills ---------- */
function tablesPage() {
  return [h("h2", {}, "Tables"), !board.on.bill ? null : h("p", { class: "soft" }, `Today: ${count(board.today.bills, "paid bill")}${OWNER ? ", " + rs(board.today.total) : ""}`),
    h("div", { class: "grid" }, board.tables.map((t) => h("button", { class: "table" + (t.orders.length ? " busy" : "") + (t.call ? " calling" : ""), onclick: () => showTable(t.id) }, h("b", {}, t.name), h("span", { class: "num" }, t.orders.length ? board.on.bill ? rs(t.total) : "In use" : "Free"), t.call ? h("span", {}, CALL[t.call.what]) : null)))];
}
const tableOf = (id) => board.tables.find((t) => t.id === id);
function showTable(id) {
  const t = tableOf(id), billing = board.on.bill, waiting = t.orders.some((o) => o.status === "new");
  sheet(h("h2", {}, t.name), ...(t.orders.length ? t.orders.map((o) => h("div", {}, o.status === "new" ? h("div", { class: "tag" }, "Not accepted yet") : null, h("ul", { class: "lines" }, o.lines.map((l) => { const li = line(l, billing); li.append(h("button", { class: "quiet", "aria-label": "Take off " + l.name, onclick: () => ask("Take this off the bill?", `${l.qty} × ${l.name}, ${rs(l.price * l.qty)}`, "Take off", () => post(`lines/${l.id}/remove`)) }, "Take off")); return li; })))) : [h("p", { class: "soft", style: "margin:10px 0" }, "No orders yet.")]),
    !billing ? null : t.bill ? sums(t.bill) : total("Total", 0), t.bill ? h("div", { class: "row", style: "margin-bottom:10px" }, h("button", { class: "grow", onclick: () => discount(id) }, t.bill.discount ? "Change discount" : "Discount"), h("button", { class: "grow", onclick: () => showBill(t.bill) }, "View or print bill")) : null,
    h("div", { class: "row wrap" }, h("button", { onclick: closeSheet }, "Back"), h("button", { class: "grow", onclick: () => addTo(t) }, "Add dishes"), t.orders.length ? h("button", { class: "main grow", disabled: waiting, onclick: () => pay(id) }, waiting ? "Answer the new order first" : billing ? "Paid" : "Finish") : null));
}
function discount(id) {
  const b = tableOf(id).bill; let kind = b.percent ? "pct" : "rs";
  const value = h("input", { name: "value", type: "number", inputmode: "numeric", min: 0, step: 1, required: true, value: b.percent || b.discount || "" }), chips = h("div", { class: "chips" });
  const show = () => chips.replaceChildren(...[["rs", "Rupees"], ["pct", "Percent (%)"]].map(([k, label]) => h("button", { type: "button", class: "chip", "aria-pressed": String(k === kind), onclick: () => { kind = k; show(); value.focus(); } }, label)));
  const set = async (n) => { const bill = await post(`tables/${id}/discount`, { kind, value: n }), t = tableOf(id); t.bill = bill; t.total = bill.total; showTable(id); };
  show();
  sheet(h("h2", {}, "Discount for " + b.table), h("p", { class: "soft" }, `The food comes to ${rs(b.subtotal)}.`), submit(h("form", { class: "form" }, chips, h("label", {}, "How much off?", value), h("button", { class: "main big" }, "Save discount")), () => set(Number(value.value))),
    h("div", { class: "row" }, h("button", { class: "grow", onclick: () => showTable(id) }, "Back"), b.discount ? h("button", { class: "quiet", onclick: act(() => set(0)) }, "Remove discount") : null));
}
function pay(id) {
  const t = tableOf(id);
  const close = (method) => act(async () => { const v = await post(`tables/${id}/close`, { method, total: t.total }); showBill(v); });
  if (!board.on.bill) return ask(`Finish ${t.name}?`, "Do this when the guests have paid and left. The next guests start fresh.", "Finish table", () => post(`tables/${id}/close`));
  if (!t.total) return ask(`Clear ${t.name}?`, "There is nothing to pay on this table.", "Clear table", () => post(`tables/${id}/close`, { method: "cash" }));
  sheet(h("h2", {}, `${t.name}: ${rs(t.total)}`), h("p", { class: "soft", style: "margin:4px 0 14px" }, "How did they pay? This closes the bill and sends it to the guest's phone."), h("div", { class: "gap" }, Object.entries(METHOD).map(([k, label]) => h("button", { class: "main big", onclick: close(k) }, label)), h("button", { onclick: closeSheet }, "Back")));
}
const showBill = (v) => sheet(invoice(v), h("div", { class: "row noprint" }, h("button", { class: "grow", onclick: () => printBill(v) }, "Print or save as PDF"), h("button", { class: "main grow", onclick: closeSheet }, "Done")));
async function getMenu() { if (menuVersion !== board.menu || !menuItems.length) { menuItems = (await api("menu")).items; menuVersion = board.menu; } return menuItems; }
async function addTo(t) {
  try {
    const items = await getMenu(), cart = new Map(), id = newId(), list = h("div"), note = h("input", { maxlength: 200, placeholder: "Note (optional)", "aria-label": "Note" });
    const go = h("button", { class: "main grow", disabled: true, onclick: act(async () => { await post(`tables/${t.id}/orders`, { id, note: note.value, items: [...cart].map(([id, qty]) => ({ id, qty })) }); closeSheet(); say("Sent to the kitchen."); }) }, "Choose dishes");
    const change = () => { const l = items.filter((i) => cart.has(i.id)).map((i) => ({ ...i, qty: cart.get(i.id) })); go.disabled = !l.length; go.textContent = l.length ? "Send to kitchen, " + rs(sum(l)) : "Choose dishes"; };
    const find = h("input", { type: "search", placeholder: "Search dishes", "aria-label": "Search dishes", oninput: () => fill() });
    const fill = () => { const w = find.value.trim().toLowerCase(); list.replaceChildren(...menuList(items.filter((i) => !w || (i.name + i.category).toLowerCase().includes(w)), cart, change)); };
    fill();
    sheet(h("h2", {}, "Add dishes to " + t.name), h("div", { style: "margin:10px 0" }, find), list, h("div", { style: "margin:12px 0" }, note), h("div", { class: "row", style: "position:sticky;bottom:-24px;background:var(--panel);padding:10px 0" }, h("button", { onclick: closeSheet }, "Back"), go));
  } catch (e) { say(e.message); }
}

/* ---------- menu ---------- */
async function menuPage() {
  const items = await getMenu(), find = h("input", { type: "search", placeholder: "Search dishes", "aria-label": "Search dishes", oninput: () => fill() }), list = h("div");
  const pics = new Map(makeCards(items).flatMap((c) => c.items.map((i) => [i.id, photoOf(c, i)])));
  const fill = () => { const w = find.value.trim().toLowerCase(); let last; list.replaceChildren(...items.filter((i) => !w || (i.name + i.category).toLowerCase().includes(w)).flatMap((i) => [i.category !== last ? h("h2", { style: "margin-top:22px" }, last = i.category) : null, h("div", { class: "manage row wrap" }, i.photo ? h("img", { src: `/api/photo/${i.id}?v=${i.photo}`, alt: "", loading: "lazy" }) : pics.get(i.id) ? h("img", { src: `/food/small/${pics.get(i.id)}.webp`, alt: "", loading: "lazy" }) : art(i.category), h("div", { class: "grow", style: "min-width:150px" }, i.name, kindTag(i.kind), h("div", { class: "soft num" }, rs(i.price))),
    OWNER ? h("button", { onclick: () => edit(i) }, "Edit") : null, h("button", { class: i.available ? "" : "main", onclick: act(async () => { await post(`items/${i.id}/available`, { available: !i.available }); menuVersion = null; draw(); }) }, i.available ? "Mark finished" : "Back on menu"))]).filter(Boolean)); };
  fill();
  return [h("div", { class: "row wrap" }, h("h2", { class: "grow" }, "Menu"), OWNER ? h("button", { class: "main", onclick: () => edit() }, "Add a dish") : null), h("p", { class: "soft", style: "margin:4px 0 12px" }, `${count(items.length, "dish", "dishes")}, ${items.filter((i) => i.photo).length} with a photo`), find, list];
}
function edit(i) {
  const sections = [...new Set(menuItems.map((x) => x.category))];
  const kind = h("select", { name: "kind" }, [["", "Not marked"], ...Object.entries(KIND)].map(([v, l]) => h("option", { value: v, selected: (i?.kind || "") === v }, l)));
  const done = () => { menuVersion = null; closeSheet(); draw(); };
  const form = submit(h("form", { class: "form two" }, field("Name", { name: "name", value: i?.name, maxlength: 60 }), field("Price (Rs.)", { name: "price", type: "number", min: 0, step: 1, value: i?.price }), field("Section", { name: "category", value: i?.category, maxlength: 40, list: "sections" }), h("datalist", { id: "sections" }, sections.map((s) => h("option", { value: s }))), h("label", {}, "Type", kind),
    h("label", { style: "grid-column:1/-1" }, "Short description (optional)", h("input", { name: "description", value: i?.description, maxlength: 120 })), h("button", { class: "main", style: "grid-column:1/-1" }, i ? "Save dish" : "Add dish")), async (d) => { await post("items" + (i ? "/" + i.id : ""), { ...d, price: Number(d.price) }); done(); });
  const pick = i && h("input", { type: "file", accept: "image/*", onchange: async () => { if (!pick.files[0]) return; pick.disabled = true; try { await photo(i.id, pick.files[0]); done(); say("Photo saved."); } catch (e) { say(e.message); } pick.disabled = false; } });
  sheet(h("h2", {}, i ? "Edit dish" : "Add a dish"), form, i ? h("label", {}, i.photo ? "Change the photo" : "Add a photo", pick) : h("p", { class: "soft" }, "You can add a photo after saving."),
    h("div", { class: "row", style: "margin-top:14px" }, h("button", { class: "grow", onclick: closeSheet }, "Back"), i ? h("button", { class: "quiet", onclick: () => ask(`Delete ${i.name}?`, "Old bills keep it. To hide it for today only, use Mark finished.", "Delete dish", async () => { await api("staff/items/" + i.id, { method: "DELETE" }); menuVersion = null; draw(); }) }, "Delete dish") : null));
}
async function photo(id, file) { // cropped and shrunk here, so the menu stays quick on slow internet
  const img = await createImageBitmap(file).catch(() => { throw new Error("This device can't read that photo. Try a JPG."); });
  const W = 800, H = 600, c = h("canvas", { width: W, height: H }), k = Math.max(W / img.width, H / img.height);
  c.getContext("2d").drawImage(img, (W - img.width * k) / 2, (H - img.height * k) / 2, img.width * k, img.height * k);
  await api("staff/photos/" + id, { method: "PUT", file: await new Promise((ok) => c.toBlob(ok, "image/jpeg", .8)) });
}

/* ---------- paid bills ---------- */
const clock = (t) => new Date(t).toLocaleTimeString("en-GB", { timeZone: "Asia/Kathmandu", hour: "numeric", minute: "2-digit", hour12: true });
const billRows = (bills) => bills.map((b) => h("div", { class: "manage row" }, h("div", { class: "grow" }, h("b", {}, `${b.number}. ${b.table}`), h("div", { class: "soft" }, `${clock(b.at)}, ${methodName(b.method)}`)), h("span", { class: "num" }, rs(b.total)), h("button", { onclick: act(async () => showBill(await api("staff/invoice/" + b.id))) }, "View")));
async function billsPage() {
  const bills = await api("staff/bills");
  return [h("h2", {}, "Paid bills today"), ...(bills.length ? billRows(bills) : [h("p", { class: "empty", style: "margin-top:12px" }, "Bills paid today will show up here, so you can print one again.")])];
}

/* ---------- owner pages ---------- */
const dayName = (s, o = { weekday: "short", day: "numeric", month: "short" }) => new Date(s + "T00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC", ...o }), hourName = (n) => `${n % 12 || 12} ${n < 12 ? "am" : "pm"}`;
const box = (title, ...kids) => h("section", { class: "card" }, h("h3", { style: "margin-bottom:8px" }, title), ...kids.flat());
const meter = (rows, name, value, text, tap) => { const max = Math.max(1, ...rows.map(value)); return rows.map((r) => h(tap ? "button" : "div", { class: "meter", onclick: tap && (() => tap(r)) }, h("span", {}, name(r)), h("span", {}, h("i", { style: `width:${(value(r) / max) * 100}%` })), h("span", { class: "num" }, text(r)))); };
const sold = (rows) => h("ul", { class: "lines" }, rows.map((r) => h("li", {}, h("b", { class: "num", style: "min-width:44px" }, String(r.qty)), h("span", {}, r.name), h("span", { class: "num" }, rs(r.total)))));
// The first few, with the rest behind a button, so "Every day" is never far down the page.
const few = (rows, draw, what) => rows.length <= 8 ? draw(rows) : [draw(rows.slice(0, 6)), h("details", {}, h("summary", {}, `Show all ${count(rows.length, what, what === "dish" ? "dishes" : undefined)}`), draw(rows.slice(6)))].flat();
const addUp = (rows, k) => rows.reduce((s, x) => s + x[k], 0);
// One day in full at the top, then every day there has been.
async function salesPage() {
  const all = await api("staff/sales"), d = await api("staff/day/" + (day || all.today)), today = d.day === all.today;
  const go = (to) => { day = to === all.today ? null : to; draw(); scrollTo(0, 0); }, step = (n) => new Date(Date.parse(d.day + "T00:00Z") + n * 86400000).toISOString().slice(0, 10);
  const big = (label, value, more) => h("div", { class: "fact" }, h("span", {}, label), h("b", { class: "num" }, value), more ? h("small", {}, more) : null);
  const inUse = board.tables.filter((t) => t.total), months = new Map();
  for (const x of all.days) months.set(x.day.slice(0, 7), [...(months.get(x.day.slice(0, 7)) || []), x]);
  const pick = h("input", { type: "date", value: d.day, max: all.today, "aria-label": "Choose a day", onchange: () => { if (pick.value && pick.value <= all.today) go(pick.value); } });
  return [h("div", { class: "row wrap" }, h("h2", { class: "grow" }, today ? "Today" : dayName(d.day, { weekday: "long", day: "numeric", month: "long", year: "numeric" })),
      h("div", { class: "row days" }, h("button", { onclick: () => go(step(-1)) }, "Day before"), pick, h("button", { disabled: today, onclick: () => go(step(1)) }, "Next day"))),
    h("div", { class: "facts" }, big("Sales", rs(d.total), count(d.bills.length, "paid bill")), big("Orders", String(d.orders), d.rejected.length ? d.rejected.length + " rejected" : null), big("Average bill", d.bills.length ? rs(Math.round(d.total / d.bills.length)) : "-"),
      today ? big("Not paid yet", rs(addUp(inUse, "total")), count(inUse.length, "table")) : null, d.discount ? big("Discounts given", rs(d.discount)) : null, d.tax ? big("Tax", rs(d.tax)) : null, d.feedback?.count ? big("Stars from guests", d.feedback.average.toFixed(1), count(d.feedback.count, "bill")) : null),
    !d.bills.length && !d.orders && !d.rejected.length ? h("p", { class: "empty" }, today ? "Nothing yet today. Orders and paid bills will show up here." : "Nothing happened on this day.") : h("div", { class: "sales" },
      box("Bills", d.bills.length ? few(d.bills, billRows, "bill") : h("p", { class: "soft" }, "No paid bills.")), h("div", { class: "gap" },
        d.methods.length ? box("How people paid", h("ul", { class: "lines" }, d.methods.map((r) => h("li", {}, h("b", {}, methodName(r.method)), h("span", {}, count(r.bills, "bill")), h("span", { class: "num" }, rs(r.total)))))) : null,
        d.dishes.length ? box("Dishes sold", few(d.dishes, sold, "dish")) : null, d.hours.length ? box("Orders by hour", meter(d.hours, (r) => hourName(r.hour), (r) => r.orders, (r) => count(r.orders, "order"))) : null,
        d.rejected.length ? box("Rejected orders", d.rejected.map((o) => h("div", { class: "manage" }, h("b", {}, `${o.table}, ${clock(o.at)}`), h("p", {}, o.lines.map((l) => `${l.qty} × ${l.name}`).join(", ")), h("p", { class: "soft" }, o.reason)))) : null,
        d.removed.length ? box("Taken off a bill", d.removed.map((l) => h("div", { class: "manage row" }, h("div", { class: "grow" }, h("b", {}, `${l.qty} × ${l.name}`), h("div", { class: "soft" }, `${l.table}, ${clock(l.at)}${l.number ? `, bill ${l.number}` : ""}`)), h("span", { class: "num" }, rs(l.total))))) : null)),
    h("div", { class: "row wrap", style: "margin-top:30px" }, h("h2", { class: "grow" }, "Every day"), all.days.length ? h("a", { class: "btn", href: "/api/staff/export" }, "Download for Excel") : null),
    all.days.length ? h("p", { class: "soft" }, "Press a day to see everything that happened on it.") : h("p", { class: "empty", style: "margin-top:12px" }, "Each day with a paid bill will be listed here."),
    ...[...months].map(([m, days], i) => h("details", { class: "month", open: !i }, h("summary", {}, h("span", {}, dayName(m + "-01", { month: "long", year: "numeric" })), h("span", { class: "num" }, `${rs(addUp(days, "total"))}, ${count(addUp(days, "bills"), "bill")}`)), meter(days, (r) => dayName(r.day, { weekday: "short", day: "numeric" }), (r) => r.total, (r) => `${rs(r.total)}, ${count(r.bills, "bill")}`, (r) => go(r.day)))),
    all.top.length ? h("div", { class: "sales" }, box("Best sellers, last 30 days", sold(all.top)), box("Busy hours, last 30 days", meter(all.hours, (r) => hourName(r.hour), (r) => r.orders, (r) => count(r.orders, "order")))) : null];
}
async function feedbackPage() {
  const d = await api("staff/feedback"), stars = (n) => h("span", { class: "gold", role: "img", "aria-label": `${n} out of 5` }, "★".repeat(n), h("span", { class: "off" }, "★".repeat(5 - n)));
  if (!d.count) return [h("h2", {}, "Feedback"), h("p", { class: "empty", style: "margin-top:12px" }, "What guests say after paying will show up here.")];
  return [h("h2", {}, "Feedback"), h("p", { class: "average" }, h("b", {}, d.average.toFixed(1)), ` out of 5, from ${count(d.count, "bill")}`),
    ...d.list.map((f) => h("article", { class: "manage" }, h("div", { class: "row wrap" }, stars(f.stars), h("b", { class: "grow" }, f.table), h("span", { class: "soft" }, `${when(f.at)}, bill ${f.number ?? "-"}`)), f.comment ? h("p", { class: "said" }, f.comment) : null))];
}
function codesPage() {
  const local = board.address || /^(localhost|127\.)/.test(location.hostname);
  const code = (t) => { const q = qrcode(0, "M"); q.addData(`${board.address || location.origin}/?t=${t.token}`, "Byte"); q.make(); const d = h("div"); d.innerHTML = q.createSvgTag({ cellSize: 4, margin: 16, scalable: true }); return d.firstElementChild; };
  return [h("div", { class: "noprint" }, h("h2", {}, "QR codes"), h("p", { class: "soft", style: "margin:4px 0 12px" }, "Print these, cut them out and put one on each table. Print them at least 5 cm wide."), local ? h("p", { class: "note" }, board.address ? "These codes work only while the app runs on this laptop, for phones on the same Wi-Fi. Print from the real website instead." : "This is a test address. Print from the real website, or phones won't be able to open the codes.") : null,
    submit(h("form", { class: "row", style: "max-width:460px" }, h("input", { name: "name", class: "grow", maxlength: 30, required: true, placeholder: "New table name", "aria-label": "New table name" }), h("button", {}, "Add table")), async (d) => { await post("tables", d); draw(); }), h("button", { class: "main", style: "margin-top:12px", onclick: () => print() }, "Print all codes")),
    h("div", { class: "codes" }, board.tables.map((t) => h("div", { class: "code" }, h("img", { src: "/logo/still.webp", alt: "" }), h("strong", {}, board.name), code(t), h("h2", {}, t.name), h("p", {}, "Scan to see the menu and order"), h("div", { class: "row noprint", style: "justify-content:center" }, h("button", { class: "quiet", onclick: () => rename(t) }, "Rename"), h("button", { class: "quiet", onclick: () => ask(`New code for ${t.name}?`, "The printed code will stop working and you'll need to print this one again. Do this if someone is misusing the code.", "Make new code", () => post(`tables/${t.id}/newcode`)) }, "New code"), h("button", { class: "quiet", onclick: () => ask(`Remove ${t.name}?`, "Its printed code will stop working. Old bills are kept.", "Remove table", () => post(`tables/${t.id}/remove`)) }, "Remove")))))];
}
function rename(t) { sheet(h("h2", {}, "Rename " + t.name), submit(h("form", { class: "form" }, field("New name", { name: "name", value: t.name, maxlength: 30 }), h("button", { class: "main" }, "Save name")), async (d) => { await post(`tables/${t.id}/rename`, d); closeSheet(); })); }
async function settingsPage() {
  const s = await api("staff/settings");
  const save = async (d) => { await post("settings", d); say("Saved."); if (Object.values(d).some((v) => typeof v === "boolean")) draw(); };
  const toggle = (key, label, about) => { const box = h("input", { type: "checkbox", role: "switch", checked: s[key], onchange: async () => { box.disabled = true; try { await save({ [key]: box.checked }); } catch (e) { box.checked = !box.checked; say(e.message); } box.disabled = false; } }); return h("label", { class: "switch" }, h("span", { class: "grow" }, label, h("small", {}, about)), box); };
  const parts = () => h("section", { class: "card" }, h("h3", {}, "Turn parts on or off"), h("p", { class: "soft" }, "Turning one off hides it for guests and staff straight away. Nothing is deleted."),
    toggle("waiter", "Call waiter", "Guests call for help, water, cutlery or the bill"), toggle("bill", "Bill", "Guests and staff see the bill, with discount and print"), toggle("feedback", "Feedback", "Stars and comments after paying"));
  const billCard = () => h("section", { class: "card" }, h("h3", {}, "Bill details"), h("p", { class: "soft" }, "Leave these empty if you are not sure. Empty ones are not printed. Ask your accountant before adding tax."),
    submit(h("form", { class: "form" }, field("PAN", { name: "pan", value: s.pan, maxlength: 30, required: false }), field("VAT number", { name: "vat", value: s.vat, maxlength: 30, required: false }), field("Tax added to the bill (%)", { name: "taxRate", type: "number", min: 0, max: 50, step: "any", value: s.taxRate || "", required: false }), h("button", {}, "Save bill details")), (d) => save({ ...d, taxRate: Number(d.taxRate) })));
  const password = () => h("section", { class: "card" }, h("h3", {}, "Owner password"), h("p", { class: "soft" }, "Only you should know it. It opens this page and turns on the counter laptop."), submit(h("form", { class: "form" }, field("New password", { name: "password", type: "password", minlength: 8, autocomplete: "new-password" }), h("button", {}, "Change password")), async (d) => { await post("password", d); location.reload(); }));
  const counter = () => h("section", { class: "card" }, h("h3", {}, "Counter laptop"), h("p", { class: "soft", style: "margin-bottom:12px" }, "It stays open with no password. If it is lost or sold, turn it off here. To use a laptop again, type your password on it once."),
    h("button", { onclick: () => ask("Turn off every counter laptop?", "They will stop showing orders until you type your password on them again.", "Turn off", () => post("counters")) }, "Turn off every counter laptop"));
  const reviewCard = () => h("section", { class: "card" }, h("h3", {}, "Google review link"), h("p", { class: "soft" }, "Every guest sees this link after paying, whatever stars they give. Leave it empty to hide it."),
    submit(h("form", { class: "form" }, field("Link", { name: "review", type: "url", value: s.review, maxlength: 500, required: false, placeholder: "https://" }), h("button", {}, "Save link")), save));
  return [h("h2", {}, "Settings"), h("div", { class: "sales" }, parts(), s.bill ? billCard() : null, s.feedback ? reviewCard() : null, counter(), password()), h("button", { style: "margin-top:16px", onclick: act(async () => { await api("logout", { method: "POST", data: {} }); location.reload(); }) }, "Log out")];
}

/* ---------- the door ---------- */
function door(ready, forgot) {
  $("door").hidden = false;
  const use = OWNER ? "owner" : "counter", send = (path) => async (d) => { await api(path, { method: "POST", data: { ...d, use, keep: !!d.keep } }); location.reload(); };
  const about = (text) => h("p", { class: "soft" }, text), keep = () => !OWNER ? null : h("label", { class: "toggle" }, h("input", { type: "checkbox", name: "keep" }), "Keep me logged in on my own phone");
  $("door").replaceChildren(logo("E"), h("h1", { style: "margin:18px 0 4px" }, !ready ? forgot ? "Set a new password" : "Set up your restaurant" : OWNER ? "Owner page" : "Turn on the counter laptop"), ready
    ? submit(h("form", { class: "form" }, about(OWNER ? "It closes by itself after an hour." : "Do this once on this laptop. After that it opens without a password."), field("Owner password", { name: "password", type: "password", autocomplete: OWNER ? "current-password" : "off" }), keep(), h("button", { class: "main big" }, OWNER ? "Open" : "Turn on")), send("login"))
    : submit(h("form", { class: "form" }, about((forgot ? "This also turns off the counter laptop, until you turn it on again. " : "Do this once. ") + "Choose an owner password of at least 8 characters."), field("Setup code", { name: "code", type: "password", autocomplete: "off" }), field("Owner password", { name: "owner", type: "password", minlength: 8, autocomplete: "new-password" }), h("button", { class: "main big" }, "Finish setup")), send("setup")),
    ready ? h("button", { class: "quiet", onclick: () => door(false, true) }, "Forgot the password?") : forgot ? h("button", { onclick: () => door(true) }, "Back") : "");
}
(async () => {
  $("mark").append(logo("A")); $("door").append(h("div", { class: "busy" }, logo("F"), h("p", { class: "soft" }, "Opening…")));
  try {
    const who = await api("login");
    if (OWNER ? !who.owner : !who.counter) return door(who.ready);
    if (OWNER) setInterval(() => { if (waited(who.owner) > 0) location.reload(); }, 20000); // closes the page when the hour is over
    update(await api("staff/state")); $("shell").hidden = false; $("door").hidden = true; $("door").replaceChildren(); draw();
    live("staff/live", "staff/state", update, (ok) => { $("off").hidden = ok; });
  } catch (e) { $("door").hidden = false; $("door").replaceChildren(h("p", { class: "empty" }, e.message), h("button", { class: "wide", onclick: () => location.reload() }, "Try again")); }
})();
