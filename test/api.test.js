// Runs against a real local copy of the server: npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const port = 8791, base = `http://localhost:${port}`, dir = mkdtempSync(join(tmpdir(), "ramailo-"));
let server, owner, staff;
const id = () => crypto.randomUUID().replaceAll("-", "");
async function call(path, { method = "GET", data, cookie, origin = base } = {}) {
  const res = await fetch(`${base}/api/${path}`, { method, body: data && JSON.stringify(data), headers: { origin, ...(cookie && { cookie }) } });
  const body = await res.text();
  let out; try { out = JSON.parse(body); } catch { out = body; }
  return { status: res.status, out, cookie: res.headers.get("set-cookie")?.split(";")[0], res };
}
const post = (path, data, cookie) => call(path, { method: "POST", data: data || {}, cookie });

before(async () => {
  server = spawn(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "dev", "--port", port, "--persist-to", dir, "--var", "SETUP_CODE:setup-code-123"], { stdio: "ignore", detached: process.platform !== "win32" });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(base + "/api/menu")).ok) return; } catch {} await new Promise((r) => setTimeout(r, 500)); }
  throw new Error("server did not start");
});
after(() => {
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"]); else process.kill(-server.pid);
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
});

test("setup needs the code, works once, and the two logins differ", async () => {
  assert.equal((await post("setup", { code: "wrong-code-1", owner: "owner-pass", staff: "staff-pass" })).status, 401);
  assert.equal((await post("setup", { code: "setup-code-123", owner: "same-pass", staff: "same-pass" })).status, 400);
  const s = await post("setup", { code: "setup-code-123", owner: "owner-pass", staff: "staff-pass" });
  assert.equal(s.status, 200); owner = s.cookie;
  assert.match(s.res.headers.get("set-cookie"), /HttpOnly; Secure; SameSite=Strict/);
  assert.equal((await post("setup", { code: "guess", owner: "hacker-pass", staff: "hacker-two" })).status, 401);
  assert.equal((await call("staff/state", { cookie: owner })).status, 200, "a wrong code changes nothing");
  const l = await post("login", { password: "staff-pass" });
  assert.equal(l.out.role, "staff"); staff = l.cookie;
});
test("nothing private opens without a login, and staff can't do owner things", async () => {
  for (const p of ["state", "sales", "export", "invoice/1"]) assert.equal((await call("staff/" + p)).status, 401, p);
  for (const [p, d] of [["items", { name: "x", category: "y", price: 1 }], ["tables", { name: "x" }], ["password", { role: "owner", password: "12345678" }]]) assert.equal((await post("staff/" + p, d, staff)).status, 403, p);
  assert.equal((await call("staff/sales", { cookie: staff })).status, 403);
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
  assert.equal(sales.days[0].total, 300); assert.equal(sales.methods[0].method, "qr");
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
  ws.send("ping"); await post(`t/${t.token}/call`, { what: "waiter" }); await new Promise((r) => setTimeout(r, 400));
  assert.ok(got.includes("pong")); assert.equal(JSON.parse(got.at(-1)).call, "waiter"); ws.close();
});
test("changing the staff password logs staff out, and guessing gets blocked", async () => {
  assert.equal((await post("staff/password", { role: "staff", password: "new-staff-pass" }, owner)).status, 200);
  assert.equal((await call("staff/state", { cookie: staff })).status, 401);
  let last; for (let i = 0; i < 9; i++) last = (await post("login", { password: "guess-" + i })).status;
  assert.equal(last, 429);
});
