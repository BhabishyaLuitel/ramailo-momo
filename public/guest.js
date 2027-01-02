import { $, h, rs, sum, api, live, say, sheet, closeSheet, line, total, invoice, newId, kindTag, CALL, printBill, logo, logoReady } from "/common.js";
import { DOORS, makeCards, search, suggest } from "/cards.js";
import { TASTE } from "/taste.js";
import { picture, watchPictures } from "/pictures.js";

const token = new URLSearchParams(location.search).get("t"), key = "guest:" + token;
const load = () => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } };
const saved = load(), cart = new Map(saved.cart || []);
let mine = saved.mine || [], orderId = saved.orderId || newId(), pending = saved.pending || null, menu = { items: [] }, view = null, billOpen = false, callOpen = false, orderOpen = false, lastCall, doneTimer, seen = null;
const save = () => { try { localStorage.setItem(key, JSON.stringify({ cart: [...cart], mine, orderId, pending })); } catch {} };
const STATUS = { new: "Waiting for staff", cooking: "Being prepared", served: "Served" };
$("sheet").addEventListener("close", () => { billOpen = callOpen = orderOpen = false; });

/* ---------- menu ---------- */
let cards = [], cameFromHome = false;
const door = () => DOORS.find((d) => d.id === location.hash.slice(1));
const inCart = (card) => card.items.reduce((s, i) => s + (cart.get(i.id) || 0), 0);
const priceOf = (card) => { const p = card.items.map((i) => i.price), low = Math.min(...p); return (low < Math.max(...p) ? "From " : "") + rs(low); };
const tasteOf = (item) => TASTE[item?.of.name] || "";
const starLine = (s) => s && h("span", { class: "stars", role: "img", "aria-label": `${s.mean.toFixed(1)} out of 5 stars from ${s.n} guests` }, `★ ${s.mean.toFixed(1)}`, h("small", {}, ` (${s.n})`));
const drawBack = () => h("button", { class: "back", onclick: () => { if (cameFromHome) history.back(); else location.hash = ""; } }, "‹ All food");

const badge = (n) => n ? h("span", { class: "count" }, String(n)) : null;

// A box: one picture, one name. Used for the six on the first screen and the ones inside them.
const box = (of, onclick, price, n) => h("button", { class: "door", onclick }, picture(of), badge(n), h("span", {}, h("b", {}, of.name), price ? h("small", { class: "num" }, price) : null));
const cardBox = (card) => box(card, () => pick(card), card.items.every((i) => !i.available) ? "Finished today" : priceOf(card), inCart(card));

// One exact dish, as in search, Popular and Help me choose.
function dishButton(card, item) {
  return h("button", { class: "card-dish" + (item.available ? "" : " out"), onclick: () => pick(card, item) }, picture(card, item), badge(cart.get(item.id)),
    h("span", { class: "card-text" }, h("b", {}, item.name), tasteOf(item) ? h("span", { class: "taste" }, tasteOf(item)) : null, starLine(item.stars),
      h("span", { class: "price num" }, item.available ? rs(item.price) : "Finished today")));
}
function popular() {
  const all = cards.flatMap((card) => card.items.map((item) => ({ card, item }))), ordered = (menu.popular || []).map((id) => all.find((x) => x.item.id === id)).filter(Boolean);
  const house = all.filter((x) => /best seller|signature/i.test(x.item.description)); // until there are enough real orders
  return [...new Set([...ordered, ...house])].filter((x) => x.item.available && !x.item.of.adult).slice(0, 8);
}
function drawMenu() {
  cards = makeCards(menu.items.filter((i) => !$("veg").checked || i.kind === "v"), menu.ratings);
  const typed = $("find").value.trim(), at = door(), none = (t) => h("p", { class: "empty" }, t);
  if (typed) {
    const found = search(cards, typed).slice(0, 24);
    $("menu").replaceChildren(h("h2", { class: "title" }, found.length ? "Did you mean" : "Nothing found"), found.length ? h("div", { class: "cards" }, found.map((f) => dishButton(f.card, f.item))) : none("Try another word, or tap Help me choose."));
  } else if (at) {
    const list = cards.filter((c) => c.door === at.id);
    $("menu").replaceChildren(h("div", { class: "row where" }, drawBack(), h("h2", {}, at.name)), list.length ? h("div", { class: "doors" }, list.map(cardBox)) : none("No veg dishes here."));
  } else {
    const best = popular();
    $("menu").replaceChildren(h("div", { class: "doors" }, DOORS.map((d) => box(d, () => { cameFromHome = true; location.hash = d.id; }))),
      ...(best.length ? [h("h2", { class: "title" }, "Popular"), h("div", { class: "popular" }, best.map((x) => dishButton(x.card, x.item)))] : []));
  }
  watchPictures();
}
addEventListener("hashchange", () => { if (!door()) cameFromHome = false; $("find").value = ""; drawMenu(); scrollTo({ top: 0, behavior: "instant" }); });

// The card that opens from a box: every variant with its own picture. Tap one, choose the size if there is one, add.
function pick(card, item) {
  const kinds = [...new Set(card.items.map((i) => i.a))];
  let a = item ? item.a : kinds.length === 1 ? kinds[0] : null, b = item ? item.b : null, qty = 1;
  const variants = h("div", { class: "variants" + (kinds.length > 4 ? " many" : "") }), rest = h("div", { class: "choice" });
  const ofKind = (v) => card.items.filter((i) => i.a === v);
  const show = () => { // redrawn after every tap; the pictures above stay, so the steam doesn't jump
    const could = ofKind(a), now = could.find((i) => i.b === b && i.available) || could.find((i) => i.available) || could[0];
    if (now) b = now.b;
    for (const t of variants.children) t.setAttribute("aria-pressed", String(t.dataset.kind === a));
    const add = h("button", { class: "main big grow", disabled: !now?.available || !view?.open, onclick: () => { cart.set(now.id, Math.min(50, (cart.get(now.id) || 0) + qty)); closeSheet(); drawMenu(); bar(); say(`${qty} × ${now.name} added.`); } },
      !now ? "Tap a picture" : !now.available ? "Finished today" : view && !view.open ? "Kitchen is closed" : `Add, ${rs(now.price * qty)}`);
    rest.replaceChildren(...[
      now ? h("div", { class: "picked" }, h("b", {}, now.name, kindTag(now.kind)), tasteOf(now) || now.description ? h("span", { class: "taste" }, [tasteOf(now), now.description].filter(Boolean).join(". ")) : null, starLine(now.stars)) : null,
      could.length > 1 ? h("div", { class: "chips", role: "group", "aria-label": "How much?" }, could.map((i) => h("button", { type: "button", class: "chip", "aria-pressed": String(i.b === b), disabled: !i.available, onclick: () => { b = i.b; show(); } }, h("b", {}, i.b), h("span", {}, i.available ? rs(i.price) : "Finished")))) : null,
      token ? h("div", { class: "row addrow" }, stepper(qty, (v) => { qty = v; show(); }, 1), add) : h("p", { class: "note" }, "Scan the code on your table to order.")].filter(Boolean));
  };
  if (kinds.length === 1) variants.replaceChildren(picture(card, ofKind(a)[0], true));
  else variants.replaceChildren(...kinds.map((v) => {
    const all = ofKind(v), low = Math.min(...all.map((i) => i.price)), out = all.every((i) => !i.available);
    return h("button", { type: "button", class: "variant" + (out ? " out" : ""), "data-kind": v, "aria-pressed": "false", disabled: out, onclick: () => { a = v; show(); rest.scrollIntoView({ block: "nearest" }); } }, picture(card, all[0]), badge(all.reduce((n, i) => n + (cart.get(i.id) || 0), 0)), h("b", {}, v), h("small", { class: "num" }, out ? "Finished" : (all.length > 1 ? "From " : "") + rs(low)));
  }));
  sheet(h("div", { class: "row" }, h("h2", { class: "grow" }, card.name), h("button", { class: "close", "aria-label": "Close", onclick: closeSheet }, "✕")), variants, rest);
  show(); watchPictures(variants);
}
function stepper(qty, set, least = 0) {
  return h("div", { class: "qty" }, h("button", { type: "button", "aria-label": "One less", disabled: qty <= least, onclick: () => set(qty - 1) }, "−"), h("b", { class: "num" }, String(qty)), h("button", { type: "button", "aria-label": "One more", disabled: qty >= 50, onclick: () => set(qty + 1) }, "+"));
}

/* ---------- help me choose ---------- */
$("choose").onclick = () => {
  const want = {}, steps = [["temp", "What do you feel like?", [["Something hot", "hot"], ["A cold drink", "cold"]]], ["spicy", "How spicy?", [["Spicy", true], ["Not spicy", false]]], ["veg", "Veg or non-veg?", [["Veg", true], ["Non-veg", false], ["Anything", null]]]];
  let from = 0;
  const show = () => {
    const step = want.temp === "cold" ? null : steps.find(([k]) => !(k in want));
    if (step) return sheet(h("h2", { class: "title" }, step[1]), h("div", { class: "gap" }, step[2].map(([label, v]) => h("button", { class: "big answer " + (step[0] === "temp" ? v : ""), onclick: () => { want[step[0]] = v; show(); } }, label)), h("button", { onclick: closeSheet }, "Back to menu")));
    const all = makeCards(menu.items, menu.ratings), ids = popular().map((x) => x.item.id), good = suggest(all, ids, want);
    // Too few? Add close ones and say what is different, rather than show a short list.
    if (want.temp === "hot" && good.length < 3) good.push(...suggest(all, ids, { ...want, spicy: !want.spicy }).slice(0, 3 - good.length).map((x) => ({ ...x, but: want.spicy ? "Not spicy" : "Spicy" })));
    const three = Array.from({ length: Math.min(3, good.length) }, (_, i) => good[(from + i) % good.length]);
    sheet(h("h2", { class: "title" }, "Try one of these"), h("div", { class: "cards three" }, three.map((x) => { const c = dishButton(x.card, x.item); if (x.but) c.querySelector(".card-text").append(h("span", { class: "tag" }, x.but)); return c; })),
      h("div", { class: "gap", style: "margin-top:14px" }, good.length > 3 ? h("button", { onclick: () => { from += 3; show(); } }, "Show 3 more") : null, h("button", { onclick: closeSheet }, "Back to menu")));
    watchPictures($("sheet"));
  };
  show();
};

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
  $("order").disabled = !n || !view?.open; $("order").textContent = n ? `Order ${n}, ${rs(sum(chosen()))}` : "Order";
  $("myBill").textContent = view?.total ? "Bill " + rs(view.total) : view && !view.on.bill ? "My order" : "My bill";
}
$("find").oninput = drawMenu; $("veg").onchange = drawMenu;

/* ---------- ordering ---------- */
// pending is what was last sent. On bad internet the order can arrive while the answer gets lost, so
// nothing leaves the basket until the server shows that order. Dishes added since then stay in the basket.
function settle(v, sure) {
  if (!pending || !(sure || v.orders.some((o) => o.id === pending.id))) return;
  for (const [id, qty] of pending.items) { const left = (cart.get(id) || 0) - qty; left > 0 ? cart.set(id, left) : cart.delete(id); }
  mine = [...mine, pending.id].slice(-20); pending = null; orderId = newId(); save(); drawMenu();
  if (orderOpen) { orderOpen = false; setTimeout(sent); }
}
$("order").onclick = () => {
  const note = h("input", { maxlength: 200, placeholder: "Less spicy, no onion…" });
  const go = h("button", { class: "main grow", onclick: async () => {
    go.disabled = true; go.textContent = "Sending…"; problem.hidden = true;
    try {
      if (pending) { update(await api("t/" + token)); if (!pending) return; } // did the last try get through after all?
      const items = chosen().map((i) => ({ id: i.id, qty: i.qty }));
      pending = { id: orderId, items: items.map((i) => [i.id, i.qty]) }; save();
      const v = await api(`t/${token}/orders`, { method: "POST", data: { id: orderId, note: note.value, items } });
      settle(v, true); update(v);
    } catch (e) {
      if (e.status >= 400 && e.status < 500) { pending = null; save(); } // the server said no, so it wasn't ordered
      if (e.status === 409) { closeSheet(); say(e.message); return loadMenu().catch(() => {}); }
      go.disabled = false; go.textContent = "Send again"; problem.hidden = false; problem.textContent = `${e.message} Your order is NOT confirmed yet. It is saved on this phone, and sending again won't order twice.`;
    }
  } }, "Send order");
  const lines = h("div"), problem = h("p", { class: "note", role: "alert", hidden: true });
  const draw = () => {
    const list = chosen();
    if (!list.length) return closeSheet();
    lines.replaceChildren(h("ul", { class: "lines basket" }, list.map((l) => h("li", {}, h("span", { class: "grow" }, l.name, h("span", { class: "soft num" }, rs(l.price * l.qty))), stepper(l.qty, (v) => { v ? cart.set(l.id, v) : cart.delete(l.id); drawMenu(); bar(); draw(); })))), total("This order", sum(list)), view.taxRate ? h("p", { class: "soft" }, `${view.taxRate}% tax is added on the bill.`) : "");
  };
  draw();
  sheet(h("h2", {}, "Your order"), lines, h("label", {}, "Note for the kitchen (optional)", note), problem, h("div", { class: "row", style: "margin-top:14px" }, h("button", { class: "grow", onclick: closeSheet }, "Back"), go));
  orderOpen = true;
};
function sent() {
  sheet(h("div", { class: "hero" }, logo("C"), h("h2", {}, "Order sent!"), h("p", {}, "The staff will accept it in a moment.")), h("div", { class: "row" }, h("button", { class: "grow", onclick: closeSheet }, "Back to menu"), h("button", { class: "main grow", onclick: bill }, "See my order")));
}
function bill() {
  const list = view.orders.filter((o) => o.status !== "rejected" || mine.includes(o.id)), b = view.bill, d = $("sheet"), at = billOpen ? d.scrollTop : 0;
  const billing = view.on.bill;
  sheet(h("h2", {}, billing ? "My bill" : "My order"),
    ...(list.length ? list.map((o) => h("p", { class: "placed" }, h("span", { class: "tag " + o.status }, o.status === "rejected" ? "Not accepted: " + o.reason : STATUS[o.status]), h("span", {}, o.lines.map((l) => `${l.qty} × ${l.name}`).join(", ")))) : [h("p", { class: "soft", style: "margin:10px 0" }, "Nothing ordered yet.")]),
    !billing ? h("div", { style: "margin-top:12px" }) : b ? invoice(b) : h("p", { class: "soft", style: "margin:12px 0" }, "The bill starts when the staff accept your order."),
    b ? h("button", { class: "wide", style: "margin-bottom:10px", onclick: () => printBill(b) }, "Print or save as PDF") : null,
    h("div", { class: "row" }, h("button", { class: "grow", onclick: closeSheet }, "Back to menu"), b && view.on.waiter ? h("button", { class: "main grow", onclick: () => calling() ? callSheet() : call("bill") }, calling()?.what === "bill" ? "Bill asked for" : "Ask for the bill") : null));
  billOpen = true; d.scrollTop = at;
}
$("myBill").onclick = bill;

/* ---------- call the waiter ---------- */
const calling = () => view?.call && view.call.status !== "done" ? view.call : null;
const CALL_STATE = { new: "Staff have been told", coming: "On the way", done: "Done" };
async function call(what, button) {
  if (button) { button.disabled = true; button.textContent = "Calling…"; }
  try { const v = await api(`t/${token}/call`, { method: "POST", data: { what } }); billOpen = false; update(v); callSheet(); }
  catch (e) { say("The waiter was not called. " + e.message); if (button) { button.disabled = false; button.textContent = CALL[what]; } }
}
function callSheet() {
  const c = calling(), steps = Object.keys(CALL_STATE);
  billOpen = false;
  sheet(...(c ? [h("h2", {}, CALL[c.what]), h("ol", { class: "steps" }, steps.map((s, i) => h("li", { class: i <= steps.indexOf(c.status) ? "on" : "" }, CALL_STATE[s]))), h("p", { class: "soft" }, "Need something else? You can call again when this is done.")]
    : [h("h2", {}, "What do you need?"), h("div", { class: "two" }, Object.entries(CALL).filter(([k]) => k !== "bill" || view.on.bill).map(([k, label]) => h("button", { class: "big answer", onclick: (e) => call(k, e.currentTarget) }, label)))]),
    h("button", { class: "wide", style: "margin-top:14px", onclick: closeSheet }, "Back to menu"));
  callOpen = true;
}
$("callBtn").onclick = $("callState").onclick = callSheet;
function showCall() { // the strip above the buttons, and a message when staff answer
  $("callBtn").hidden = !view.on.waiter; if (callOpen && !view.on.waiter) closeSheet();
  const c = view.call, was = lastCall, strip = $("callState"), moved = was && c && was.at === c.at && was.status !== c.status;
  lastCall = c;
  if (moved) { navigator.vibrate?.(150); say(c.status === "done" ? `${CALL[c.what]}: done. Call again any time.` : "A waiter is on the way."); }
  if (calling()) { clearTimeout(doneTimer); doneTimer = null; strip.hidden = false; }
  else if (c && moved) { strip.hidden = false; doneTimer = setTimeout(() => { strip.hidden = true; doneTimer = null; }, 30000); }
  else if (!c || !doneTimer) strip.hidden = true;
  if (c) { strip.textContent = `${CALL[c.what]}: ${CALL_STATE[c.status]}`; strip.className = "callstate " + c.status; }
  if (callOpen) { if (c?.status === "done" && moved) closeSheet(); else if (c?.status !== was?.status || c?.at !== was?.at) callSheet(); }
}

function paidSheet(paid, order) {
  if (paid.hidden) return view.on.feedback ? feedback(paid, order) : thanks();
  sheet(invoice(paid), h("div", { class: "row" }, h("button", { class: "grow", onclick: () => printBill(paid) }, "Print or save as PDF"), h("button", { class: "main grow", onclick: () => view.on.feedback ? feedback(paid, order) : closeSheet() }, view.on.feedback ? "Next" : "Done")));
}
const thanks = (more) => sheet(h("div", { class: "hero" }, logo("B"), h("h2", {}, "Dhanyabaad!"), h("p", {}, [more, "See you again."].filter(Boolean).join(" "))), h("button", { class: "main big wide", onclick: closeSheet }, "Done"));
// After paying: stars for the visit and a few words if they like. No name, and it can be skipped.
function feedback(paid, order) {
  let stars = 0;
  const pickRow = h("div", { class: "pickstars large", role: "group", "aria-label": "Stars for your visit" }), box = h("div"), words = h("textarea", { maxlength: 500, rows: 3 });
  const draw = () => { pickRow.replaceChildren(...[1, 2, 3, 4, 5].map((v) => h("button", { type: "button", class: v <= stars ? "lit" : "", "aria-label": `${v} out of 5`, "aria-pressed": String(v === stars), onclick: () => { stars = v; draw(); } }, "★"))); send.disabled = !stars; send.textContent = stars ? "Send" : "Tap a star first"; };
  const send = h("button", { class: "main big wide", onclick: async () => {
    send.disabled = true; send.textContent = "Sending…";
    try { await api(`t/${token}/feedback`, { method: "POST", data: { order, stars, comment: words.value } }); thanks("We got your stars."); }
    catch (e) { draw(); say("Not sent. " + e.message); }
  } });
  draw(); box.append(pickRow, h("label", {}, "Anything to tell us? (optional)", words), h("div", { style: "margin-top:12px" }, send));
  sheet(h("h2", { style: "text-align:center" }, "How was your visit?"), box,
    view.review ? h("a", { class: "btn wide", style: "margin-top:12px", href: view.review, target: "_blank", rel: "noopener noreferrer" }, "Review us on Google") : null, // the same for everyone, whatever they rate
    h("details", {}, h("summary", {}, "Rate each dish (optional)"), rateBox(paid, order)), h("button", { class: "wide", onclick: closeSheet }, "Close"));
}
// A star for each dish, shown later on the menu.
function rateBox(paid, order) {
  return h("section", { class: "rate" },
    [...new Map(paid.lines.map((l) => [l.id, l])).values()].map((l) => {
      const row = h("div", { class: "row wrap" }), draw = (n) => row.replaceChildren(h("span", { class: "grow" }, l.name), h("div", { class: "pickstars", role: "group", "aria-label": "Stars for " + l.name }, [1, 2, 3, 4, 5].map((v) => h("button", { type: "button", class: v <= n ? "lit" : "", "aria-label": `${v} out of 5`, "aria-pressed": String(v === n), onclick: async () => { draw(v); try { await api(`t/${token}/rate`, { method: "POST", data: { order, item: l.id, stars: v } }); } catch (e) { draw(n); say(e.message); } } }, "★"))));
      draw(0); return row;
    }));
}

/* ---------- live updates ---------- */
async function update(v) {
  const before = seen; view = v; settle(v); seen = new Map(v.orders.map((o) => [o.id, o.status]));
  $("shut").hidden = v.open; showCall();
  if (v.menu !== menu.version && menu.items.length) loadMenu().catch(() => {});
  for (const o of v.orders) if (before && mine.includes(o.id) && before.get(o.id) === "new" && o.status !== "new") { navigator.vibrate?.(150); say(o.status === "rejected" ? "Sorry, we can't make this order: " + o.reason : "Your order is accepted. The kitchen is on it!"); }
  bar(); if (billOpen) bill();
  // My orders are gone from the open bill: it was paid. Show the finished bill once.
  const done = mine.filter((id) => !seen.has(id));
  if (done.length) {
    for (const id of done.reverse()) { // newest first. A rejected order opens no bill, so try the one before it.
      try {
        const paid = await api(`t/${token}/invoice/${id}`);
        if (!mine.includes(id)) return; // another update already showed it
        mine = mine.filter((x) => !done.includes(x)); save();
        return paidSheet(paid, id);
      } catch (e) { if (e.status !== 404) return; mine = mine.filter((x) => x !== id); save(); }
    }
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
// The logo builds itself on the first visit. After that it only spins if the menu is slow. A tap skips it.
const splash = $("splash"), hide = () => { splash.classList.add("bye"); setTimeout(() => splash.remove(), 300); };
const opening = (async () => {
  let before = true; try { before = sessionStorage.opened; sessionStorage.opened = 1; } catch {}
  if (before || matchMedia("(prefers-reduced-motion: reduce)").matches) return splash.append(logo("F"));
  if (!await logoReady(2500)) return splash.append(logo("F"));
  splash.append(logo("D")); await new Promise((ok) => { splash.onclick = ok; setTimeout(ok, 3400); });
})();
$("mark").append(logo("A")); $("hello").append(logo("B"));
(async () => {
  try {
    if (!token) { $("scan").hidden = false; await loadMenu(); opening.then(hide); return; }
    const [t] = await Promise.all([api("t/" + encodeURIComponent(token)), loadMenu()]);
    $("where").textContent = t.table; $("shop").hidden = $("bar").hidden = false;
    update(t);
    live(`t/${token}/live`, "t/" + token, update, (ok) => { $("off").hidden = ok; });
    opening.then(hide);
  } catch (e) {
    opening.then(hide);
    if (e.status === 404) { $("scan").hidden = false; $("help").textContent = e.message; return loadMenu().catch(() => {}); }
    $("off").hidden = false; $("off").textContent = e.message; setTimeout(() => location.reload(), 5000);
  }
})();
