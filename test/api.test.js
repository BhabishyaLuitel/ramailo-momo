// Runs against a real local copy of the server: npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { app, id } from "../scripts/for-tests.mjs";

const { base, call, post, start, stop } = app(8791);
let owner, staff;
before(start); after(stop);

test("setup needs the code and one owner password, and turns on the counter with no staff password", async () => {
  assert.equal((await post("setup", { code: "wrong-code-1", owner: "owner-pass" })).status, 401);
  assert.equal((await post("setup", { code: "setup-code-123", owner: "short" })).status, 400);
  const s = await post("setup", { code: "setup-code-123", owner: "owner-pass", use: "counter" });
  assert.equal(s.status, 200); staff = s.cookie; assert.match(staff, /^login=/);
  assert.match(s.res.headers.get("set-cookie"), /Max-Age=34560000; HttpOnly; Secure; SameSite=Strict/, "it stays open");
  assert.equal((await post("setup", { code: "guess", owner: "hacker-pass" })).status, 401);
  assert.equal((await call("staff/state", { cookie: staff })).status, 200, "a wrong code changes nothing");
  const l = await post("login", { password: "owner-pass" }); owner = l.cookie;
  assert.match(l.res.headers.get("set-cookie"), /^owner=.*Max-Age=3600;/, "the owner page closes after an hour");
  assert.match((await post("login", { password: "owner-pass", keep: true })).res.headers.get("set-cookie"), /Max-Age=2592000;/, "unless they ask to stay logged in");
  const see = async (cookie) => { const { counter, owner } = (await call("login", { cookie })).out; return [counter, !!owner]; };
  assert.deepEqual([await see(staff), await see(owner), await see(`${staff}; ${owner}`), await see("")], [[true, false], [false, true], [true, true], [false, false]]);
});
test("nothing private opens without a login, and staff can't do owner things", async () => {
  for (const p of ["state", "sales", "day/2027-01-01", "bills", "export", "invoice/1"]) assert.equal((await call("staff/" + p)).status, 401, p);
  for (const [p, d] of [["items", { name: "x", category: "y", price: 1 }], ["tables", { name: "x" }], ["password", { password: "12345678" }], ["counters", {}]]) assert.equal((await post("staff/" + p, d, staff)).status, 403, p);
  for (const p of ["sales", "day/2027-01-01", "feedback", "settings", "export"]) assert.equal((await call("staff/" + p, { cookie: staff })).status, 403, p);
  assert.equal((await call("staff/state", { cookie: owner })).status, 200);
});
test("other websites can't make changes", async () => {
  assert.equal((await call("staff/open", { method: "POST", data: { open: false }, cookie: owner, origin: "https://evil.example" })).status, 403);
});
test("an order goes from guest to paid bill", async () => {
  const { out: board } = await call("staff/state", { cookie: staff });
  assert.deepEqual(board.tables.map((t) => t.name), ["Cabin 11", "Cabin 12", "Cabin 13", "Cabin 14"]);
  const t = board.tables[1], menu = (await call("menu")).out.items, momo = menu.find((i) => i.name === "Chicken Steam Momo"), tea = menu.find((i) => i.name === "Milk Tea");
  const one = id(), order = { id: one, note: "less spicy", items: [{ id: momo.id, qty: 2, price: 1 }, { id: tea.id, qty: 1 }] };
  assert.equal((await post(`t/${t.token}/orders`, order)).out.total, 0, "not on the bill until accepted");
  assert.equal((await post(`t/${t.token}/orders`, order)).out.orders.length, 1, "sending twice makes one order");
  assert.equal((await post(`staff/tables/${t.id}/close`, { method: "cash" }, staff)).status, 409, "can't close with an unanswered order");
  await post("staff/orders/" + one, { status: "cooking" }, staff);
  assert.equal((await call("t/" + t.token)).out.total, 300, "price comes from the server");
  assert.equal((await call(`t/${t.token}/invoice/${one}`)).status, 404, "no invoice before paying");
  const two = id();
  await post(`t/${t.token}/orders`, { id: two, items: [{ id: tea.id, qty: 5 }] });
  assert.equal((await post("staff/orders/" + two, { status: "rejected" }, staff)).status, 400, "a reason is needed");
  await post("staff/orders/" + two, { status: "rejected", reason: "This dish is finished" }, staff);
  const view = (await call("t/" + t.token)).out;
  assert.equal(view.orders.find((o) => o.id === two).reason, "This dish is finished"); assert.equal(view.total, 300);
  const bill = (await post(`staff/tables/${t.id}/close`, { method: "qr" }, staff)).out;
  assert.equal(bill.total, 300); assert.equal(bill.number, 1);
  assert.equal((await call(`t/${t.token}/invoice/${one}`)).out.total, 300, "the guest gets the bill");
  assert.equal((await call(`t/${t.token}/invoice/${id()}`)).status, 404, "strangers don't");
  const rate = (d, tk = t.token) => post(`t/${tk}/rate`, { order: one, item: momo.id, stars: 5, ...d });
  assert.equal((await rate({ stars: 2 })).status, 200); assert.equal((await rate()).status, 200, "a guest can change their mind");
  for (const [d, tk] of [[{ stars: 6 }], [{ stars: 4.5 }], [{ item: 99 }], [{ order: id() }], [{}, board.tables[0].token]]) assert.ok((await rate(d, tk)).status >= 400, "only paid dishes, from the right table: " + JSON.stringify(d));
  assert.deepEqual((await call("menu")).out.ratings, [[momo.id, 1, 5]], "one rating for each dish on a bill");
  assert.equal((await call("t/" + t.token)).out.orders.length, 0, "the next guests start fresh");
  assert.equal((await post(`staff/tables/${t.id}/close`, { method: "cash" }, staff)).status, 409);
  const sales = (await call("staff/sales", { cookie: owner })).out;
  assert.equal(sales.days[0].total, 300); assert.equal(sales.days[0].day, sales.today);
  await post(`staff/tables/${t.id}/orders`, { id: id(), items: [{ id: momo.id, qty: 1 }, { id: tea.id, qty: 1 }] }, staff); // the next guests, with one dish taken off and a discount
  const now = (await call("staff/state", { cookie: staff })).out.tables[1].orders[0].lines.find((l) => l.name === "Milk Tea");
  await post(`staff/lines/${now.id}/remove`, {}, staff); await post(`staff/tables/${t.id}/discount`, { kind: "rs", value: 30 }, staff); await post(`staff/tables/${t.id}/close`, { method: "cash" }, staff);
  const day = (await call("staff/day/" + sales.today, { cookie: owner })).out;
  assert.deepEqual([day.total, day.bills.map((b) => [b.number, b.total, b.method]), day.discount, day.orders], [400, [[2, 100, "cash"], [1, 300, "qr"]], 30, 2]);
  assert.deepEqual(day.methods, [{ method: "qr", bills: 1, total: 300 }, { method: "cash", bills: 1, total: 100 }]);
  assert.deepEqual(day.dishes.map((d) => [d.name, d.qty, d.total]), [["Chicken Steam Momo", 3, 390], ["Milk Tea", 1, 40]]);
  assert.deepEqual([day.rejected.map((o) => [o.table, o.reason, o.lines[0].qty]), day.removed.map((l) => [l.name, l.qty, l.total])], [[["Cabin 12", "This dish is finished", 5]], [["Milk Tea", 1, 40]]]);
  assert.deepEqual((await call("staff/bills", { cookie: staff })).out, day.bills, "the counter can print today's bills again");
  const empty = (await call("staff/day/2026-02-28", { cookie: owner })).out; assert.deepEqual([empty.total, empty.bills, empty.orders], [0, [], 0]);
  for (const d of ["2026-02-30", "today", ""]) assert.equal((await call("staff/day/" + d, { cookie: owner })).status, 400, d);
  assert.deepEqual((await call("menu")).out.popular, [momo.id, tea.id], "paid dishes become popular, most first; rejected ones don't count");
  assert.match((await call("staff/export", { cookie: owner })).out, /"Cabin 12","qr","Chicken Steam Momo","2","130","260"/);
});
test("bad orders are refused", async () => {
  const { out: board } = await call("staff/state", { cookie: staff }), t = board.tables[0], path = `t/${t.token}/orders`;
  for (const items of [[], [{ id: 1, qty: -1 }], [{ id: 1, qty: 1.5 }], [{ id: 1, qty: 999 }], [{ id: 99999, qty: 1 }]]) assert.ok((await post(path, { id: id(), items })).status >= 400, JSON.stringify(items));
  assert.equal((await post("t/nope/orders", { id: id(), items: [{ id: 1, qty: 1 }] })).status, 404);
  await post("staff/items/1/available", { available: false }, staff);
  assert.equal((await post(path, { id: id(), items: [{ id: 1, qty: 1 }] })).status, 409, "finished dish");
  for (let i = 0; i < 4; i++) assert.equal((await post(path, { id: id(), items: [{ id: 2, qty: 1 }] })).status, 200);
  assert.equal((await post(path, { id: id(), items: [{ id: 2, qty: 1 }] })).status, 429, "too many unanswered");
  await post("staff/open", { open: false }, staff);
  assert.equal((await post(`t/${board.tables[2].token}/orders`, { id: id(), items: [{ id: 2, qty: 1 }] })).status, 409, "closed kitchen");
  await post("staff/open", { open: true }, staff);
});
test("live updates reach the right people", async () => {
  const { out: board } = await call("staff/state", { cookie: staff }), t = board.tables[3], got = [];
  const ws = new WebSocket(`${base.replace("http", "ws")}/api/t/${t.token}/live`, { headers: { origin: base } });
  ws.onmessage = (e) => got.push(e.data);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  ws.send("ping"); await post(`t/${t.token}/call`, { what: "water" }); await new Promise((r) => setTimeout(r, 400));
  assert.ok(got.includes("pong")); assert.equal(JSON.parse(got.at(-1)).call.what, "water"); ws.close();
});
test("the owner can turn counters off, only the owner page logs out, and guessing gets blocked", async () => {
  assert.equal((await post("logout", {}, staff)).status, 200); assert.equal((await call("staff/state", { cookie: staff })).status, 200, "a counter can't be logged out by mistake");
  assert.equal((await post("counters", {}, owner)).status, 404); assert.equal((await post("staff/counters", {}, owner)).status, 200);
  assert.equal((await call("staff/state", { cookie: staff })).status, 401);
  const changed = await post("staff/password", { password: "new-owner-pass" }, owner); assert.equal(changed.status, 200);
  assert.equal((await call("staff/sales", { cookie: owner })).status, 401, "the old login ends"); assert.equal((await call("staff/sales", { cookie: changed.cookie })).status, 200);
  assert.equal((await post("login", { password: "owner-pass" })).status, 401); assert.equal((await post("login", { password: "new-owner-pass", use: "counter" })).status, 200);
  await post("logout", {}, changed.cookie); assert.equal((await call("staff/sales", { cookie: changed.cookie })).status, 401);
  let last; for (let i = 0; i < 9; i++) last = (await post("login", { password: "guess-" + i })).status;
  assert.equal(last, 429);
});
