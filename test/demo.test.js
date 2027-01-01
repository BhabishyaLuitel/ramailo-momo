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
