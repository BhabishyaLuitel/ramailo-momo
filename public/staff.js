import { $, h, rs, sum, count, api, live, say, sheet, closeSheet, menuList, line, total, invoice, newId, art, when, METHOD, KIND, kindTag, CALL, sums, printBill, methodName, logo } from "/common.js";
import { makeCards } from "/cards.js";
import { photoOf } from "/pictures.js";

let role, board, skew = 0, tab = "orders", known = null, audio, worker, menuItems = [], menuVersion;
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
  const first = !known, isNew = (k) => !first && !known.has(k);
  board = b; skew = Date.now() - b.now;
  for (const t of b.tables) {
    for (const o of t.orders) if (o.status === "new" && isNew(o.id)) ring("New order from " + t.name, `${count(o.lines.reduce((s, l) => s + l.qty, 0), "item")}, ${rs(sum(o.lines))}`, o.id);
    if (t.call && isNew(`call${t.id}:${t.call.at}`)) ring(`${t.name}: ${CALL[t.call.what]}`, "A guest is calling the waiter", "call" + t.id);
  }
  known = now; drawCalls();
  $("name").textContent = b.name; $("openBtn").textContent = b.open ? "Taking orders" : "Orders are off";
  if (tab === "orders" || tab === "tables" || (tab === "codes" && !document.activeElement?.closest("form"))) draw(); else nav();
}
$("openBtn").onclick = () => ask(board.open ? "Stop taking orders?" : "Start taking orders?", board.open ? "Guests can see the menu but can't order. You can still add orders yourself." : "Guests will be able to order from their phones again.", board.open ? "Stop orders" : "Start orders", () => post("open", { open: !board.open }));

/* ---------- pages ---------- */
const PAGES = { orders: ["Orders", ordersPage], tables: ["Tables", tablesPage], menu: ["Menu", menuPage], sales: ["Sales", salesPage, true], feedback: ["Feedback", feedbackPage, true], codes: ["QR codes", codesPage, true], settings: ["Settings", settingsPage] };
function nav() {
  const n = fresh().length; document.title = (n ? `(${n}) ` : "") + "Staff";
  $("nav").replaceChildren(...Object.entries(PAGES).filter(([k, p]) => (!p[2] || role === "owner") && (k !== "feedback" || board.on.feedback)).map(([k, [label]]) => h("button", { "aria-current": tab === k ? "page" : null, onclick: () => open(k) }, h("span", {}, label, k === "orders" && n ? h("span", { class: "badge" }, String(n)) : null))));
}
function open(k) { tab = k; draw(); scrollTo(0, 0); }
function draw() { if (tab === "feedback" && !board.on.feedback) tab = "orders"; nav(); Promise.resolve(PAGES[tab][1]()).then((kids) => kids && $("work").replaceChildren(...kids.flat().filter(Boolean)), (e) => say(e.message)); }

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
  return [h("h2", {}, "Tables"), !board.on.bill ? null : h("p", { class: "soft" }, `Today: ${count(board.today.bills, "paid bill")}${role === "owner" ? ", " + rs(board.today.total) : ""}`),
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
    role === "owner" ? h("button", { onclick: () => edit(i) }, "Edit") : null, h("button", { class: i.available ? "" : "main", onclick: act(async () => { await post(`items/${i.id}/available`, { available: !i.available }); menuVersion = null; draw(); }) }, i.available ? "Mark finished" : "Back on menu"))]).filter(Boolean)); };
  fill();
  return [h("div", { class: "row wrap" }, h("h2", { class: "grow" }, "Menu"), role === "owner" ? h("button", { class: "main", onclick: () => edit() }, "Add a dish") : null), h("p", { class: "soft", style: "margin:4px 0 12px" }, `${count(items.length, "dish", "dishes")}, ${items.filter((i) => i.photo).length} with a photo`), find, list];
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

/* ---------- owner pages ---------- */
async function salesPage() {
  const d = await api("staff/sales");
  if (!d.bills.length) return [h("h2", {}, "Sales"), h("p", { class: "empty", style: "margin-top:12px" }, "Paid bills will show up here.")];
  const meter = (rows, name, value, text) => { const max = Math.max(...rows.map(value)); return rows.map((r) => h("div", { class: "meter" }, h("span", {}, name(r)), h("i", { style: `width:${(value(r) / max) * 100}%` }), h("span", { class: "num" }, text(r)))); };
  const dayName = (s) => new Date(s + "T00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }), hour = (n) => `${n % 12 || 12} ${n < 12 ? "am" : "pm"}`;
  const box = (title, ...kids) => h("section", { class: "card" }, h("h3", { style: "margin-bottom:8px" }, title), ...kids.flat());
  return [h("div", { class: "row wrap" }, h("h2", { class: "grow" }, "Sales, last 30 days"), h("a", { class: "btn", href: "/api/staff/export" }, "Download for Excel")), h("p", { style: "margin-top:4px" }, `${rs(d.days.reduce((s, x) => s + x.total, 0))} from ${count(d.days.reduce((s, x) => s + x.bills, 0), "bill")}`),
    h("div", { class: "sales" }, box("By day", meter(d.days, (r) => dayName(r.day), (r) => r.total, (r) => rs(r.total))), box("Best sellers", h("ul", { class: "lines" }, d.top.map((r) => h("li", {}, h("b", { class: "num", style: "min-width:44px" }, String(r.qty)), h("span", {}, r.name), h("span", { class: "num" }, rs(r.total)))))),
      box("Busy hours", meter(d.hours, (r) => hour(r.hour), (r) => r.orders, (r) => count(r.orders, "order"))), box("How people paid today", d.methods.length ? h("ul", { class: "lines" }, d.methods.map((r) => h("li", {}, h("b", {}, methodName(r.method)), h("span", {}, count(r.bills, "bill")), h("span", { class: "num" }, rs(r.total))))) : h("p", { class: "soft" }, "No paid bills today."))),
    board.on.bill ? h("h2", { style: "margin:24px 0 6px" }, "Recent bills") : null, ...(board.on.bill ? d.bills : []).map((b) => h("div", { class: "manage row" }, h("div", { class: "grow" }, h("b", {}, `${b.number}. ${b.table}`), h("div", { class: "soft" }, when(b.at))), h("span", { class: "num" }, rs(b.total)), h("button", { onclick: act(async () => showBill(await api("staff/invoice/" + b.id))) }, "View")))];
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
  const s = role === "owner" && await api("staff/settings");
  const save = async (d) => { await post("settings", d); say("Saved."); if (Object.values(d).some((v) => typeof v === "boolean")) draw(); };
  const toggle = (key, label, about) => { const box = h("input", { type: "checkbox", role: "switch", checked: s[key], onchange: async () => { box.disabled = true; try { await save({ [key]: box.checked }); } catch (e) { box.checked = !box.checked; say(e.message); } box.disabled = false; } }); return h("label", { class: "switch" }, h("span", { class: "grow" }, label, h("small", {}, about)), box); };
  const parts = () => h("section", { class: "card" }, h("h3", {}, "Turn parts on or off"), h("p", { class: "soft" }, "Turning one off hides it for guests and staff straight away. Nothing is deleted."),
    toggle("waiter", "Call waiter", "Guests call for help, water, cutlery or the bill"), toggle("bill", "Bill", "Guests and staff see the bill, with discount and print"), toggle("feedback", "Feedback", "Stars and comments after paying"));
  const billCard = () => h("section", { class: "card" }, h("h3", {}, "Bill details"), h("p", { class: "soft" }, "Leave these empty if you are not sure. Empty ones are not printed. Ask your accountant before adding tax."),
    submit(h("form", { class: "form" }, field("PAN", { name: "pan", value: s.pan, maxlength: 30, required: false }), field("VAT number", { name: "vat", value: s.vat, maxlength: 30, required: false }), field("Tax added to the bill (%)", { name: "taxRate", type: "number", min: 0, max: 50, step: "any", value: s.taxRate || "", required: false }), h("button", {}, "Save bill details")), (d) => save({ ...d, taxRate: Number(d.taxRate) })));
  const change = (r, title, about) => h("section", { class: "card" }, h("h3", {}, title), h("p", { class: "soft" }, about), submit(h("form", { class: "form" }, field("New password", { name: "password", type: "password", minlength: 8, autocomplete: "new-password" }), h("button", {}, "Change password")), async (d) => { await post("password", { role: r, ...d }); say("Password changed."); draw(); }));
  const reviewCard = () => h("section", { class: "card" }, h("h3", {}, "Google review link"), h("p", { class: "soft" }, "Every guest sees this link after paying, whatever stars they give. Leave it empty to hide it."),
    submit(h("form", { class: "form" }, field("Link", { name: "review", type: "url", value: s.review, maxlength: 500, required: false, placeholder: "https://" }), h("button", {}, "Save link")), save));
  return [h("h2", {}, "Settings"), h("p", { class: "soft", style: "margin:4px 0 14px" }, `You are logged in as ${role}.`), role === "owner" ? h("div", { class: "sales" }, parts(), s.bill ? billCard() : null, s.feedback ? reviewCard() : null, change("staff", "Staff password", "Staff can take orders, close bills and mark dishes finished. Changing it logs all staff out."), change("owner", "Owner password", "The owner can also see sales, change the menu and print codes.")) : null, h("button", { style: "margin-top:16px", onclick: act(async () => { await api("logout", { method: "POST", data: {} }); location.reload(); }) }, "Log out")];
}

/* ---------- login ---------- */
function door(ready, forgot) {
  $("door").hidden = false;
  const enter = () => location.reload();
  $("door").replaceChildren(logo("E"), h("h1", { style: "margin:18px 0 4px" }, ready ? "Staff login" : forgot ? "Set new passwords" : "Set up your restaurant"), ready
    ? submit(h("form", { class: "form" }, field("Password", { name: "password", type: "password", autocomplete: "current-password" }), h("button", { class: "main big" }, "Log in")), async (d) => { await api("login", { method: "POST", data: d }); enter(); })
    : submit(h("form", { class: "form" }, h("p", { class: "soft" }, (forgot ? "Everyone will need to log in again. " : "Do this once. ") + "Choose two different passwords of at least 8 characters."), field("Setup code", { name: "code", type: "password", autocomplete: "off" }), field("Owner password", { name: "owner", type: "password", minlength: 8, autocomplete: "new-password" }), field("Staff password", { name: "staff", type: "password", minlength: 8, autocomplete: "new-password" }), h("button", { class: "main big" }, "Finish setup")), async (d) => { await api("setup", { method: "POST", data: d }); enter(); }),
    ready ? h("button", { class: "quiet", onclick: () => door(false, true) }, "Forgot the password?") : forgot ? h("button", { onclick: () => door(true) }, "Back to login") : "");
}
(async () => {
  $("mark").append(logo("A")); $("door").append(h("div", { class: "busy" }, logo("F"), h("p", { class: "soft" }, "Opening…")));
  try {
    const who = await api("login"); role = who.role;
    if (!role) return door(who.ready);
    update(await api("staff/state")); $("shell").hidden = false; $("door").hidden = true; $("door").replaceChildren(); draw();
    live("staff/live", "staff/state", update, (ok) => { $("off").hidden = ok; });
  } catch (e) { $("door").hidden = false; $("door").replaceChildren(h("p", { class: "empty" }, e.message), h("button", { class: "wide", onclick: () => location.reload() }, "Try again")); }
})();
