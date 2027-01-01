// Call waiter, bill, feedback and the owner's switches, against a real local copy of the server.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { app, id } from "../scripts/for-tests.mjs";

const { call, post, start, stop } = app(8792);
let owner, staff, cabins, menu;
before(async () => {
  await start();
  owner = (await post("setup", { code: "setup-code-123", owner: "owner-pass", staff: "staff-pass" })).cookie;
  staff = (await post("login", { password: "staff-pass" })).cookie;
  cabins = (await call("staff/state", { cookie: staff })).out.tables; menu = (await call("menu")).out.items;
});
after(stop);
const view = async (t) => (await call("t/" + t.token)).out;
const seen = async (t) => (await call("staff/state", { cookie: staff })).out.tables.find((x) => x.id === t.id);
const dish = (name) => menu.find((i) => i.name === name);

test("calling the waiter: one open call, then On my way, then Done", async () => {
  const [a, b] = cabins, ring = (what, t = a) => post(`t/${t.token}/call`, { what }), answer = (status, cookie = staff) => post("staff/calls/" + a.id, { status }, cookie);
  assert.equal((await ring("pizza")).status, 400);
  assert.deepEqual([(await ring("water")).out.call.what, (await ring("water")).status, (await ring("bill")).out.call.what], ["water", 200, "water"], "more taps don't make or change a call");
  const first = (await seen(a)).call; assert.deepEqual([first.what, first.status], ["water", "new"]);
  assert.equal((await seen(b)).call, null, "other cabins stay quiet");
  assert.equal((await answer("coming", "")).status, 401);
  await answer("coming"); assert.equal((await view(a)).call.status, "coming");
  assert.equal((await ring("help")).out.call.what, "water", "still the same call while staff are coming");
  await answer("done"); assert.equal((await view(a)).call.status, "done"); assert.equal((await seen(a)).call, null, "staff no longer see it");
  await answer("coming"); assert.equal((await view(a)).call.status, "done", "can't go backwards");
  assert.deepEqual([(await ring("cutlery")).out.call.what, (await seen(a)).call.status], ["cutlery", "new"], "the guest can call again");
  await answer("done"); assert.equal((await view(a)).call.status, "done", "staff can skip straight to Done");
});
test("the bill: accepted food only, discount, tax, number, and a clean cabin after paying", async () => {
  const [a, b] = cabins, momo = dish("Chicken Steam Momo"), tea = dish("Milk Tea"), yes = id(), no = id(), other = id();
  const order = (t, i, items) => post(`t/${t.token}/orders`, { id: i, items }), act = (what, data, t = a, cookie = staff) => post(`staff/tables/${t.id}/${what}`, data, cookie);
  await order(a, yes, [{ id: momo.id, qty: 2 }]); await order(a, no, [{ id: tea.id, qty: 3 }]);
  assert.equal((await view(a)).bill, null, "no bill before staff accept");
  assert.equal((await act("discount", { kind: "rs", value: 10 })).status, 409, "nothing to discount yet");
  await post("staff/orders/" + yes, { status: "cooking" }, staff); await post("staff/orders/" + no, { status: "rejected", reason: "Finished" }, staff);
  await order(b, other, [{ id: tea.id, qty: 1 }]); await post("staff/orders/" + other, { status: "cooking" }, staff);
  let bill = (await view(a)).bill; const food = momo.price * 2;
  assert.deepEqual([bill.lines.map((l) => [l.name, l.qty, l.price]), bill.subtotal, bill.total, bill.paid, bill.table], [[["Chicken Steam Momo", 2, momo.price]], food, food, false, a.name], "the rejected order isn't on it");
  assert.deepEqual(bill, (await seen(a)).bill, "guest and staff see the same bill");
  assert.equal((await view(b)).bill.total, tea.price, "cabins stay apart");
  for (const d of [{ kind: "rs", value: food + 1 }, { kind: "pct", value: 101 }, { kind: "rs", value: -5 }, { kind: "rs", value: 1.5 }, { kind: "x", value: 1 }]) assert.equal((await act("discount", d)).status, 400, JSON.stringify(d));
  assert.equal((await act("discount", { kind: "pct", value: 10 }, a, "")).status, 401, "guests can't give themselves a discount");
  assert.equal((await act("discount", { kind: "pct", value: 10 })).out.total, food - Math.round(food * .1));
  assert.equal((await act("discount", { kind: "rs", value: 60 })).out.total, food - 60);
  assert.equal((await post("staff/settings", { taxRate: 13 }, staff)).status, 403, "only the owner changes settings");
  assert.equal((await post("staff/settings", { taxRate: 99 }, owner)).status, 400);
  await post("staff/settings", { taxRate: 13, pan: "TEST 1" }, owner);
  const paidTotal = food - 60 + Math.round((food - 60) * .13); bill = (await view(a)).bill;
  assert.deepEqual([bill.total, bill.pan], [paidTotal, "TEST 1"]);
  assert.equal((await act("close", { method: "cash", total: 1 })).status, 409, "the total on the staff screen was old");
  await post(`t/${a.token}/call`, { what: "bill" }, staff);
  const paid = (await act("close", { method: "cash", total: paidTotal })).out;
  assert.deepEqual([paid.number, paid.total, paid.paid], [bill.number, paidTotal, true], "same number before and after paying");
  await post("staff/settings", { taxRate: 0, pan: "" }, owner);
  assert.equal((await call(`t/${a.token}/invoice/${yes}`)).out.total, paidTotal, "a paid bill never changes");
  assert.equal((await call(`t/${a.token}/invoice/${no}`)).status, 404, "a rejected order opens no bill");
  const clean = await view(a); assert.deepEqual([clean.orders, clean.bill, clean.total, clean.call], [[], null, 0, null], "the next guests see nothing old");
  const csv = (await call("staff/export", { cookie: owner })).out; assert.match(csv, /"Discount","1","-60","-60"/); assert.match(csv, /"Tax","1"/);
  await act("close", { method: "qr" }, b);
});
test("guests whose orders were all rejected can't see the next guests' bill", async () => {
  const t = cabins[2], first = id(), next = id(), tea = dish("Milk Tea");
  await post(`t/${t.token}/orders`, { id: first, items: [{ id: tea.id, qty: 1 }] }); await post("staff/orders/" + first, { status: "rejected", reason: "Closed" }, staff);
  assert.equal((await view(t)).orders[0].reason, "Closed", "they see why");
  await post(`t/${t.token}/orders`, { id: next, items: [{ id: tea.id, qty: 1 }] });
  assert.deepEqual((await view(t)).orders.map((o) => o.id), [next]);
  await post("staff/orders/" + next, { status: "cooking" }, staff); await post(`staff/tables/${t.id}/close`, { method: "cash" }, staff);
  assert.equal((await call(`t/${t.token}/invoice/${first}`)).status, 404);
});
async function visit(t, ...items) { // order, accept and pay. Gives back the order's id.
  const o = id(); await post(`t/${t.token}/orders`, { id: o, items: items.map((i) => ({ id: i.id, qty: 1 })) });
  await post("staff/orders/" + o, { status: "cooking" }, staff); await post(`staff/tables/${t.id}/close`, { method: "cash" }, staff); return o;
}
test("feedback: after paying only, once for each bill, and only the owner reads it", async () => {
  const t = cabins[3], open = id(), say = (d, x = t) => post(`t/${x.token}/feedback`, d);
  await post(`t/${t.token}/orders`, { id: open, items: [{ id: dish("Milk Tea").id, qty: 1 }] });
  assert.equal((await say({ order: open, stars: 5 })).status, 404, "not before paying");
  await post("staff/orders/" + open, { status: "cooking" }, staff); await post(`staff/tables/${t.id}/close`, { method: "cash" }, staff);
  for (const stars of [0, 6, 2.5, "5"]) assert.equal((await say({ order: open, stars })).status, 400);
  assert.equal((await say({ order: open, stars: 1 }, cabins[0])).status, 404, "not from another cabin");
  await say({ order: open, stars: 1 }); assert.equal((await say({ order: open, stars: 2, comment: "<b>Cold</b> tea" })).status, 200);
  await say({ order: await visit(t, dish("Milk Tea")), stars: 5 });
  assert.equal((await call("staff/feedback", { cookie: staff })).status, 403);
  const f = (await call("staff/feedback", { cookie: owner })).out;
  assert.deepEqual([f.count, f.average, f.list.map((x) => [x.table, x.stars, x.comment])], [2, 3.5, [["Cabin 14", 5, ""], ["Cabin 14", 2, "<b>Cold</b> tea"]]]);
});
test("the Google link is the same for every guest and must be a safe link", async () => {
  for (const review of ["javascript:alert(1)", "http://g.page/x", "g.page/x"]) assert.equal((await post("staff/settings", { review }, owner)).status, 400, review);
  await post("staff/settings", { review: "https://g.page/r/test/review" }, owner);
  for (const t of cabins) assert.equal((await view(t)).review, "https://g.page/r/test/review");
  await post("staff/settings", { review: "" }, owner); assert.equal((await view(cabins[0])).review, "");
});
test("the owner's switches hide each part for guests and staff, and the server refuses it too", async () => {
  const t = cabins[1], tea = dish("Milk Tea"), set = (d, cookie = owner) => post("staff/settings", d, cookie), ring = (what) => post(`t/${t.token}/call`, { what });
  assert.equal((await set({ bill: false }, staff)).status, 403); assert.equal((await set({ bill: "no" })).status, 400);
  await ring("water"); await set({ waiter: false });
  assert.equal((await ring("water")).status, 403); assert.deepEqual([(await view(t)).call, (await view(t)).on.waiter, (await seen(t)).call], [null, false, null]);
  await set({ waiter: true }); assert.equal((await view(t)).call, null, "an old call doesn't come back");

  await set({ bill: false });
  assert.equal((await ring("bill")).status, 400, "can't ask for a bill that is off"); assert.equal((await ring("help")).status, 200);
  const o = id(); await post(`t/${t.token}/orders`, { id: o, items: [{ id: tea.id, qty: 1 }] }); await post("staff/orders/" + o, { status: "cooking" }, staff);
  assert.deepEqual([(await view(t)).bill, (await seen(t)).bill, (await view(t)).orders.length], [null, null, 1], "guests still see their order");
  assert.equal((await post(`staff/tables/${t.id}/discount`, { kind: "rs", value: 1 }, staff)).status, 403);
  assert.equal((await post(`staff/tables/${t.id}/close`, {}, staff)).status, 200, "staff can still finish the table");
  const left = (await call(`t/${t.token}/invoice/${o}`)).out; assert.deepEqual([left.hidden, left.total, left.lines], [true, undefined, [{ id: tea.id, name: "Milk Tea" }]]);
  await set({ bill: true }); assert.equal((await call(`t/${t.token}/invoice/${o}`)).out.total, tea.price, "nothing was lost");

  await set({ feedback: false });
  assert.equal((await post(`t/${t.token}/feedback`, { order: o, stars: 5 })).status, 403); assert.equal((await post(`t/${t.token}/rate`, { order: o, item: tea.id, stars: 5 })).status, 403);
  await set({ feedback: true }); assert.equal((await post(`t/${t.token}/feedback`, { order: o, stars: 5 })).status, 200);
});
