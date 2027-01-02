import { DurableObject } from "cloudflare:workers";
import { MENU } from "./menu.js";
import { newSalt, hashPassword, sha256, sameText, randomHex } from "./secure.js";

const TABLES = ["Cabin 11", "Cabin 12", "Cabin 13", "Cabin 14"];
const DAY = 86400000, NPT = 345 * 60000; // Nepal is UTC+5:45
// The counter laptop is turned on once with the owner password and then stays open. The owner page closes after an hour,
// because it may have been opened on the counter laptop, unless the owner asks to stay logged in on their own device.
const COUNTER = 400 * DAY, OWNER = 3600000, OWNER_KEPT = 30 * DAY;

// Each entry runs once, in order. To change the database later, add a new entry at the end.
const MIGRATIONS = [`
  CREATE TABLE items (id INTEGER PRIMARY KEY, category TEXT NOT NULL, name TEXT NOT NULL, price INTEGER NOT NULL,
    kind TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', available INTEGER NOT NULL DEFAULT 1,
    photo INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE photos (item_id INTEGER PRIMARY KEY, data BLOB NOT NULL);
  CREATE TABLE tables (id INTEGER PRIMARY KEY, name TEXT NOT NULL, token TEXT NOT NULL UNIQUE);
  CREATE TABLE bills (id INTEGER PRIMARY KEY, table_id INTEGER NOT NULL, table_name TEXT NOT NULL, opened_at INTEGER NOT NULL,
    closed_at INTEGER, total INTEGER, method TEXT, number INTEGER UNIQUE);
  CREATE UNIQUE INDEX one_open_bill ON bills(table_id) WHERE closed_at IS NULL;
  CREATE INDEX bills_closed ON bills(closed_at);
  CREATE TABLE orders (id TEXT PRIMARY KEY, bill_id INTEGER NOT NULL, status TEXT NOT NULL, note TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL, created_at INTEGER NOT NULL, accepted_at INTEGER, served_at INTEGER);
  CREATE INDEX orders_bill ON orders(bill_id);
  CREATE INDEX orders_status ON orders(status);
  CREATE TABLE lines (id INTEGER PRIMARY KEY, order_id TEXT NOT NULL, item_id INTEGER NOT NULL, name TEXT NOT NULL, price INTEGER NOT NULL,
    qty INTEGER NOT NULL, removed INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX lines_order ON lines(order_id);
  CREATE TABLE calls (table_id INTEGER PRIMARY KEY, what TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE TABLE logins (hash TEXT PRIMARY KEY, role TEXT NOT NULL, expires INTEGER NOT NULL);
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`, `
  CREATE TABLE ratings (bill_id INTEGER NOT NULL, item_id INTEGER NOT NULL, stars INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (bill_id, item_id));
  CREATE INDEX ratings_item ON ratings(item_id);
`, `
  ALTER TABLE calls ADD COLUMN status TEXT NOT NULL DEFAULT 'new';
  UPDATE calls SET what='help' WHERE what='waiter';
`, `
  ALTER TABLE bills ADD COLUMN discount INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE bills ADD COLUMN discount_kind TEXT NOT NULL DEFAULT 'rs';
  ALTER TABLE bills ADD COLUMN tax_rate REAL NOT NULL DEFAULT 0;
`, `
  CREATE TABLE feedback (bill_id INTEGER PRIMARY KEY, table_name TEXT NOT NULL, stars INTEGER NOT NULL, comment TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE INDEX feedback_at ON feedback(at);
`];
const CALLS = ["help", "water", "cutlery", "bill"]; // why a guest calls the waiter. The words are in common.js.
// What the owner can change. Empty tax details are left off the bill.
const SETTINGS = { pan: "", vat: "", taxRate: 0, review: "", waiter: true, bill: true, feedback: true };
const SWITCHES = ["waiter", "bill", "feedback"]; // parts the owner can turn off, for guests and staff

class Bad extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
const json = (data, init) => Response.json(data, { ...init, headers: { "cache-control": "no-store", ...init?.headers } });
const text = (v, label, max) => {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s || s.length > max) throw new Bad(`${label} is missing or too long.`);
  return s;
};
const midnight = () => Math.floor((Date.now() + NPT) / DAY) * DAY - NPT;

export class Restaurant extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.fails = new Map(); // wrong passwords by address, forgotten when the object sleeps
    // "ping" is answered without waking the object up, so idle phones cost nothing.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    ctx.blockConcurrencyWhile(async () => this.migrate());
  }

  rows(query, ...args) { return this.sql.exec(query, ...args).toArray(); }
  row(query, ...args) { return this.rows(query, ...args)[0]; }
  run(query, ...args) { return this.sql.exec(query, ...args).rowsWritten; }
  meta(key) { return this.row("SELECT value FROM meta WHERE key=?", key)?.value; }
  setMeta(key, value) { this.run("INSERT INTO meta VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", key, String(value)); }

  settings() { return { ...SETTINGS, ...JSON.parse(this.meta("settings") || "{}") }; }
  on() { const s = this.settings(); return Object.fromEntries(SWITCHES.map((k) => [k, s[k]])); }
  need(name) { if (!this.settings()[name]) throw new Bad("This is turned off.", 403); }

  migrate() {
    this.run("CREATE TABLE IF NOT EXISTS migrations (id INTEGER PRIMARY KEY)");
    const done = this.row("SELECT COUNT(*) AS n FROM migrations").n;
    this.ctx.storage.transactionSync(() => {
      MIGRATIONS.slice(done).forEach((m, i) => { this.sql.exec(m); this.run("INSERT INTO migrations VALUES (?)", done + i + 1); });
      if (done) return;
      MENU.forEach((m, i) => this.run("INSERT INTO items (category,name,price,kind,description,sort) VALUES (?,?,?,?,?,?)", m.category, m.name, m.price, m.kind, m.description, i));
      TABLES.forEach((t) => this.run("INSERT INTO tables (name,token) VALUES (?,?)", t, randomHex(9)));
    });
  }

  /* ---------- requests ---------- */

  async fetch(request) {
    const [, , area, ...rest] = new URL(request.url).pathname.split("/");
    try {
      if (area === "menu" && request.method === "GET") return json(this.publicMenu());
      if (area === "photo") return this.photo(Number(rest[0]));
      if (area === "t") return await this.guest(request, ...rest);
      if (area === "login" || area === "logout" || area === "setup") return await this.account(request, area);
      if (area === "staff") return await this.staff(request, ...rest);
      throw new Bad("Not found.", 404);
    } catch (e) {
      if (e instanceof Bad) return json({ error: e.message }, { status: e.status });
      console.error(e);
      return json({ error: "Something went wrong. Please try again." }, { status: 500 });
    }
  }

  async body(request) {
    try { const b = await request.json(); if (b && typeof b === "object") return b; } catch {}
    throw new Bad("Bad request.");
  }

  /* ---------- live updates ---------- */

  connect(request, tag, first) {
    if (request.headers.get("upgrade") !== "websocket") throw new Bad("Expected a live connection.", 426);
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [tag]);
    server.send(JSON.stringify(first));
    return new Response(null, { status: 101, webSocket: client });
  }
  tell(tag, data) {
    const message = JSON.stringify(data);
    for (const ws of this.ctx.getWebSockets(tag)) try { ws.send(message); } catch {}
  }
  // Call after any change. Staff get the whole board; only the affected table's guests get theirs.
  changed(tableId) {
    this.tell("staff", this.board());
    if (tableId) this.tell("table:" + tableId, this.tableView(tableId));
  }
  menuChanged() { this.setMeta("menu", Date.now()); this.tell("staff", this.board()); for (const t of this.rows("SELECT id FROM tables")) this.tell("table:" + t.id, this.tableView(t.id)); }
  webSocketMessage() {} // clients only listen
  webSocketClose(ws) { try { ws.close(); } catch {} }

  /* ---------- reading ---------- */

  publicMenu() {
    return { name: this.env.RESTAURANT_NAME, open: this.meta("closed") !== "1", version: Number(this.meta("menu") || 0), popular: this.popular(), ratings: this.ratings(),
      items: this.rows("SELECT id,category,name,price,kind,description,available,photo FROM items ORDER BY sort,id") };
  }
  // What guests really ordered in the last 30 days, most first. Empty until there are paid bills.
  popular() {
    return this.rows(`SELECT l.item_id AS id FROM bills b JOIN orders o ON o.bill_id=b.id JOIN lines l ON l.order_id=o.id
      WHERE b.closed_at>=? AND l.removed=0 AND o.status IN ('cooking','served') GROUP BY l.item_id ORDER BY SUM(l.qty) DESC, l.item_id LIMIT 20`, midnight() - 29 * DAY).map((r) => r.id);
  }
  // Stars from our own guests: [item id, how many, sum of stars]. The pages decide how many are enough to show.
  ratings() { return !this.settings().feedback ? [] : this.rows("SELECT item_id AS id, COUNT(*) AS n, SUM(stars) AS stars FROM ratings GROUP BY item_id").map((r) => [r.id, r.n, r.stars]); }
  photo(id) {
    const p = this.row("SELECT data FROM photos WHERE item_id=?", id);
    if (!p) throw new Bad("Not found.", 404);
    return new Response(p.data, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=31536000, immutable" } });
  }
  ordersWhere(where, ...args) {
    const map = new Map();
    for (const r of this.rows(`SELECT o.*, b.table_id, b.table_name, l.id AS line_id, l.name, l.price, l.qty FROM orders o JOIN bills b ON b.id=o.bill_id
        LEFT JOIN lines l ON l.order_id=o.id AND l.removed=0 WHERE ${where} ORDER BY o.created_at, l.id`, ...args)) {
      if (!map.has(r.id)) map.set(r.id, { id: r.id, table: r.table_name, tableId: r.table_id, status: r.status, note: r.note, reason: r.reason, at: r.created_at, lines: [] });
      if (r.line_id) map.get(r.id).lines.push({ id: r.line_id, name: r.name, price: r.price, qty: r.qty });
    }
    return [...map.values()];
  }
  tableView(tableId) {
    const orders = this.ordersWhere("b.table_id=? AND b.closed_at IS NULL", tableId), s = this.settings(), bill = s.bill ? this.openBill(tableId) : null;
    return { orders, bill, total: bill?.total || 0, on: this.on(), taxRate: s.bill ? s.taxRate : 0, review: s.review, call: this.row("SELECT what,status,at FROM calls WHERE table_id=?", tableId) || null,
      open: this.meta("closed") !== "1", menu: Number(this.meta("menu") || 0) };
  }
  board() {
    const orders = this.ordersWhere("b.closed_at IS NULL AND o.status<>'rejected'");
    const on = this.on(), calls = new Map(this.rows("SELECT table_id,what,status,at FROM calls WHERE status<>'done'").map(({ table_id, ...c }) => [table_id, c]));
    return { name: this.env.RESTAURANT_NAME, now: Date.now(), on, open: this.meta("closed") !== "1", menu: Number(this.meta("menu") || 0),
      address: this.env.SHOW_ADDRESS || null, // only set by npm run show
      tables: this.rows("SELECT id,name,token FROM tables ORDER BY id").map((t) => {
        const bill = on.bill ? this.openBill(t.id) : null;
        return { ...t, call: calls.get(t.id) || null, orders: orders.filter((o) => o.tableId === t.id), bill, total: bill?.total || 0 };
      }),
      today: this.row("SELECT COUNT(*) AS bills, COALESCE(SUM(total),0) AS total FROM bills WHERE closed_at>=? AND number IS NOT NULL", midnight()) };
  }
  invoice(billId) {
    const b = this.row("SELECT * FROM bills WHERE id=? AND closed_at IS NOT NULL", billId);
    if (!b) throw new Bad("That bill isn't closed yet.", 404);
    return this.bill(b);
  }
  // The running bill, or null while nothing has been accepted.
  openBill(tableId) {
    const b = this.row("SELECT * FROM bills WHERE table_id=? AND closed_at IS NULL", tableId), bill = b && this.bill(b);
    return bill?.lines.length ? bill : null;
  }
  // The one place a bill is added up. Only accepted food counts.
  bill(b) {
    const s = this.settings(), lines = this.rows(`SELECT l.item_id AS id,l.name,l.price,SUM(l.qty) AS qty FROM lines l JOIN orders o ON o.id=l.order_id
      WHERE o.bill_id=? AND l.removed=0 AND o.status IN ('cooking','served') GROUP BY l.item_id,l.name,l.price ORDER BY MIN(l.id)`, b.id);
    const subtotal = lines.reduce((t, l) => t + l.price * l.qty, 0), taxRate = b.closed_at ? b.tax_rate : s.taxRate; // a closed bill keeps the tax it was paid with
    const discount = Math.min(subtotal, b.discount_kind === "pct" ? Math.round(subtotal * b.discount / 100) : b.discount), tax = Math.round((subtotal - discount) * taxRate / 100);
    return { name: this.env.RESTAURANT_NAME, pan: s.pan, vat: s.vat, id: b.id, number: b.number, table: b.table_name, at: b.closed_at || b.opened_at, paid: !!b.closed_at, method: b.method, lines,
      subtotal, discount, percent: b.discount_kind === "pct" ? b.discount : 0, tax, taxRate, total: subtotal - discount + tax };
  }
  // Given when the first order is accepted, so the number is the same before and after paying.
  numberBill(billId) { this.run("UPDATE bills SET number=(SELECT COALESCE(MAX(number),0)+1 FROM bills) WHERE id=? AND number IS NULL", billId); }

  /* ---------- guests ---------- */

  async guest(request, token, action, id) {
    const table = this.row("SELECT id,name FROM tables WHERE token=?", token || "");
    if (!table) throw new Bad("This table code isn't active. Please ask the staff.", 404);
    if (request.method === "GET") {
      if (!action) return json({ table: table.name, ...this.tableView(table.id) });
      if (action === "live") return this.connect(request, "table:" + table.id, this.tableView(table.id));
      if (action === "invoice") { // only a phone whose own order is on the bill can see it
        const o = this.row("SELECT o.bill_id FROM orders o JOIN bills b ON b.id=o.bill_id WHERE o.id=? AND b.table_id=? AND o.status IN ('cooking','served')", id || "", table.id);
        if (!o) throw new Bad("Not found.", 404);
        const v = this.invoice(o.bill_id);
        return json(this.settings().bill ? v : { hidden: true, number: v.number, table: v.table, lines: v.lines.map(({ id, name }) => ({ id, name })) });
      }
    }
    if (request.method === "POST" && action === "orders") {
      if (this.meta("closed") === "1") throw new Bad("The kitchen isn't taking orders right now.", 409);
      this.placeOrder(table, await this.body(request), "new");
      return json(this.tableView(table.id));
    }
    if (request.method === "POST" && action === "feedback") { // one for each bill, from a phone that ordered on it, on the same day
      this.need("feedback");
      const { order, stars, comment } = await this.body(request);
      if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new Bad("Choose 1 to 5 stars.");
      const b = typeof order === "string" && this.row(`SELECT b.id,b.table_name FROM orders o JOIN bills b ON b.id=o.bill_id WHERE o.id=? AND o.status='served' AND b.table_id=? AND b.closed_at>=?`, order, table.id, Date.now() - DAY);
      if (!b) throw new Bad("You can send feedback after paying.", 404);
      this.run("INSERT INTO feedback VALUES (?,?,?,?,?) ON CONFLICT(bill_id) DO UPDATE SET stars=excluded.stars, comment=excluded.comment, at=excluded.at", b.id, b.table_name, stars, typeof comment === "string" ? comment.trim().slice(0, 500) : "", Date.now());
      return json({ ok: true });
    }
    if (request.method === "POST" && action === "rate") { // only for food this phone's bill really paid for, on the same day
      this.need("feedback");
      const { order, item, stars } = await this.body(request);
      if (typeof order !== "string" || !Number.isInteger(item) || !Number.isInteger(stars) || stars < 1 || stars > 5) throw new Bad("Choose 1 to 5 stars.");
      const b = this.row(`SELECT b.id FROM orders o JOIN bills b ON b.id=o.bill_id WHERE o.id=? AND b.table_id=? AND b.closed_at>=?
        AND EXISTS (SELECT 1 FROM lines l JOIN orders p ON p.id=l.order_id WHERE p.bill_id=b.id AND p.status='served' AND l.item_id=? AND l.removed=0)`, order, table.id, Date.now() - DAY, item);
      if (!b) throw new Bad("You can rate a dish after paying for it.", 404);
      this.run("INSERT INTO ratings VALUES (?,?,?,?) ON CONFLICT(bill_id,item_id) DO UPDATE SET stars=excluded.stars, at=excluded.at", b.id, item, stars, Date.now());
      return json({ ok: true });
    }
    if (request.method === "POST" && action === "call") {
      const { what } = await this.body(request);
      this.need("waiter");
      if (!CALLS.includes(what) || (what === "bill" && !this.settings().bill)) throw new Bad("Choose what you need.");
      // One open call for each cabin: tapping again changes nothing until staff press Done.
      const added = this.run("INSERT INTO calls (table_id,what,at,status) VALUES (?,?,?,'new') ON CONFLICT(table_id) DO UPDATE SET what=excluded.what, at=excluded.at, status='new' WHERE calls.status='done'", table.id, what, Date.now());
      if (added) this.changed(table.id);
      return json(this.tableView(table.id));
    }
    throw new Bad("Not found.", 404);
  }

  placeOrder(table, b, status) {
    if (typeof b.id !== "string" || !/^[0-9a-f]{32}$/.test(b.id)) throw new Bad("Bad order id.");
    // The phone makes the id, so tapping twice or retrying on bad internet can't order twice.
    if (this.row("SELECT 1 AS x FROM orders WHERE id=?", b.id)) return;
    const wanted = new Map();
    for (const i of Array.isArray(b.items) ? b.items : []) {
      if (!Number.isInteger(i?.id) || !Number.isInteger(i?.qty) || i.qty < 1 || i.qty > 50) throw new Bad("Check the quantities.");
      wanted.set(i.id, i.qty);
    }
    if (!wanted.size || wanted.size > 60) throw new Bad("Choose at least one item.");
    if (status === "new" && this.row("SELECT COUNT(*) AS n FROM orders o JOIN bills b ON b.id=o.bill_id WHERE o.status='new' AND b.table_id=?", table.id).n >= 4)
      throw new Bad("Your earlier orders are still waiting. Please call the staff.", 429);
    // Prices always come from here, never from the guest's phone.
    const lines = this.rows("SELECT id,name,price FROM items WHERE available=1").filter((m) => wanted.has(m.id));
    if (lines.length !== wanted.size) throw new Bad("Something you chose just ran out. Please check your order.", 409);
    const now = Date.now(), note = typeof b.note === "string" ? b.note.trim().slice(0, 200) : "";
    this.ctx.storage.transactionSync(() => {
      // If everything so far was rejected, those guests may have left. Start a fresh bill, so nothing is shared with them.
      this.run("UPDATE bills SET closed_at=?, total=0 WHERE table_id=? AND closed_at IS NULL AND number IS NULL AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.bill_id=bills.id AND o.status<>'rejected')", now, table.id);
      this.run("INSERT OR IGNORE INTO bills (table_id,table_name,opened_at) VALUES (?,?,?)", table.id, table.name, now);
      const bill = this.row("SELECT id FROM bills WHERE table_id=? AND closed_at IS NULL", table.id).id;
      this.run("INSERT INTO orders (id,bill_id,status,note,source,created_at,accepted_at) VALUES (?,?,?,?,?,?,?)", b.id, bill, status, note, status === "new" ? "guest" : "staff", now, status === "new" ? null : now);
      for (const l of lines) this.run("INSERT INTO lines (order_id,item_id,name,price,qty) VALUES (?,?,?,?,?)", b.id, l.id, l.name, l.price, wanted.get(l.id));
      if (status !== "new") this.numberBill(bill);
    });
    this.changed(table.id);
  }

  /* ---------- accounts ---------- */

  checkPassword(password) { if (typeof password !== "string" || password.length < 8 || password.length > 100) throw new Bad("Passwords need at least 8 characters."); }
  async setPassword(password) { // the owner's. There is no staff password.
    this.checkPassword(password);
    const salt = newSalt();
    this.setMeta("password:owner", salt + ":" + await hashPassword(password, salt, this.env.SETUP_CODE));
    this.run("DELETE FROM logins WHERE role='owner'"); // everyone using the old password must log in again
  }
  closeCounters() {
    this.run("DELETE FROM logins WHERE role='staff'");
    for (const ws of this.ctx.getWebSockets("staff")) ws.close(4001, "Turned off");
  }
  cookie(role, token, age) { return `${role === "owner" ? "owner" : "login"}=${token}; Path=/api; Max-Age=${Math.floor(age / 1000)}; HttpOnly; Secure; SameSite=Strict`; }
  // role is "staff" for a counter laptop, or "owner". A device can hold both, one for each page.
  async login(role, keep) {
    const token = randomHex(32), age = role === "staff" ? COUNTER : keep ? OWNER_KEPT : OWNER;
    this.run("DELETE FROM logins WHERE expires<?", Date.now());
    this.run("INSERT INTO logins VALUES (?,?,?)", await sha256(token), role, Date.now() + age);
    return json({ role }, { headers: { "set-cookie": this.cookie(role, token, age) } });
  }
  tokens(request) { return [...(request.headers.get("cookie") || "").matchAll(/(?:^|;\s*)(?:login|owner)=([0-9a-f]{64})(?=;|$)/g)].slice(0, 4).map((m) => m[1]); }
  async who(request) { // what this device may open: { staff, owner }, each with its token and when it ends
    const is = {};
    for (const token of this.tokens(request)) {
      const l = this.row("SELECT role,expires FROM logins WHERE hash=? AND expires>?", await sha256(token), Date.now());
      if (l) is[l.role] = { token, expires: l.expires };
    }
    return is;
  }
  async account(request, area) {
    if (request.method === "GET" && area === "login") {
      const { staff, owner } = await this.who(request), headers = {};
      if (staff && staff.expires < Date.now() + COUNTER - DAY) { // starts again each day it is used, so a counter in use never closes
        this.run("UPDATE logins SET expires=? WHERE hash=?", Date.now() + COUNTER, await sha256(staff.token));
        headers["set-cookie"] = this.cookie("staff", staff.token, COUNTER);
      }
      return json({ counter: !!staff, owner: owner?.expires || null, ready: !!this.meta("password:owner") }, { headers });
    }
    if (request.method !== "POST") throw new Bad("Not found.", 404);
    if (area === "logout") {
      const { owner } = await this.who(request); // only the owner page logs out. The owner turns counters off in Settings.
      if (owner) this.run("DELETE FROM logins WHERE hash=?", await sha256(owner.token));
      return json({ ok: true }, { headers: { "set-cookie": this.cookie("owner", "", 0) } });
    }
    const from = request.headers.get("cf-connecting-ip") || "local", now = Date.now();
    const recent = (this.fails.get(from) || []).filter((t) => now - t < 15 * 60000);
    if (recent.length >= 8) throw new Bad("Too many wrong tries. Wait 15 minutes and try again.", 429);
    this.fails.set(from, [...recent, now]); // counted first, so many tries at once can't slip past
    const b = await this.body(request), role = b.use === "counter" ? "staff" : "owner";
    if (area === "setup") {
      // Also the way back in if the owner forgets the password: the code lives only in the Cloudflare account.
      if (!this.env.SETUP_CODE || this.env.SETUP_CODE.length < 12) throw new Bad("Add the SETUP_CODE secret in Cloudflare first, with at least 12 characters.", 503);
      if (!sameText(String(b.code || ""), this.env.SETUP_CODE)) throw new Bad("That setup code isn't right.", 401);
      await this.setPassword(b.owner);
      this.closeCounters();
      this.fails.delete(from);
      return this.login(role, b.keep === true);
    }
    const [salt, hash] = (this.meta("password:owner") || ":").split(":");
    if (salt && sameText(await hashPassword(String(b.password || "").slice(0, 100), salt, this.env.SETUP_CODE), hash)) { this.fails.delete(from); return this.login(role, b.keep === true); }
    throw new Bad("That password isn't right.", 401);
  }

  /* ---------- staff and owner ---------- */

  async staff(request, area, idText, action) {
    const is = await this.who(request);
    if (!is.staff && !is.owner) throw new Bad("Please log in.", 401);
    const owner = () => { if (!is.owner) throw new Bad("Only the owner can do this.", 403); };
    const m = request.method, id = Number(idText);

    if (m === "GET" && area === "state") return json(this.board());
    if (m === "GET" && area === "live") return this.connect(request, "staff", this.board());

    if (m === "POST" && area === "orders") {
      const b = await this.body(request), from = { cooking: "new", rejected: "new", served: "cooking" }[b.status];
      if (!from) throw new Bad("Bad request.");
      const o = this.row("SELECT o.status, o.bill_id, b.table_id FROM orders o JOIN bills b ON b.id=o.bill_id WHERE o.id=?", idText);
      if (!o) throw new Bad("That order is gone.", 404);
      if (o.status === from) {
        const now = Date.now();
        this.run("UPDATE orders SET status=?, reason=?, accepted_at=COALESCE(?,accepted_at), served_at=COALESCE(?,served_at) WHERE id=?",
          b.status, b.status === "rejected" ? text(b.reason, "The reason", 120) : "", b.status === "cooking" ? now : null, b.status === "served" ? now : null, idText);
        if (b.status === "cooking") this.numberBill(o.bill_id);
        this.changed(o.table_id);
      }
      return json({ ok: true });
    }
    if (m === "POST" && area === "lines") { // taken off the bill, but kept in the records
      const l = this.row("SELECT b.table_id FROM lines l JOIN orders o ON o.id=l.order_id JOIN bills b ON b.id=o.bill_id WHERE l.id=? AND b.closed_at IS NULL", id);
      if (!l) throw new Bad("That bill is already closed.", 409);
      this.run("UPDATE lines SET removed=1 WHERE id=?", id);
      this.changed(l.table_id);
      return json({ ok: true });
    }
    if (m === "POST" && area === "calls") { // "Done" stays until the next call or the next guests, so the guest's phone can show it
      const from = { coming: "('new')", done: "('new','coming')" }[(await this.body(request)).status];
      if (!from) throw new Bad("Bad request.");
      if (this.run(`UPDATE calls SET status=? WHERE table_id=? AND status IN ${from}`, from === "('new')" ? "coming" : "done", id)) this.changed(id);
      return json({ ok: true });
    }
    if (m === "POST" && area === "open") { this.setMeta("closed", (await this.body(request)).open ? 0 : 1); this.menuChanged(); return json({ ok: true }); }

    if (m === "POST" && area === "tables" && action) {
      const table = this.row("SELECT id,name FROM tables WHERE id=?", id);
      if (!table) throw new Bad("No such table.", 404);
      if (action === "orders") { this.placeOrder(table, await this.body(request), "cooking"); return json({ ok: true }); }
      if (action === "discount") {
        this.need("bill");
        const { kind, value } = await this.body(request), bill = this.openBill(id);
        if (!bill) throw new Bad("There is no bill here yet.", 409);
        if (!["rs", "pct"].includes(kind) || !Number.isInteger(value) || value < 0) throw new Bad("Type the discount as a whole number.");
        if (value > (kind === "pct" ? 100 : bill.subtotal)) throw new Bad("The discount is bigger than the bill.");
        this.run("UPDATE bills SET discount=?, discount_kind=? WHERE id=?", value, kind, bill.id);
        this.changed(id);
        return json(this.openBill(id));
      }
      if (action === "close") {
        const b = await this.body(request), billing = this.settings().bill, method = billing ? b.method : "none", expected = billing ? b.total : undefined; // without bills, staff only press Finish
        if (billing && !["cash", "qr", "card"].includes(method)) throw new Bad("Choose how they paid.");
        const bill = this.row("SELECT * FROM bills WHERE table_id=? AND closed_at IS NULL", id);
        if (!bill) throw new Bad("That bill is already closed.", 409);
        if (this.row("SELECT 1 AS x FROM orders WHERE bill_id=? AND status='new'", bill.id)) throw new Bad("Accept or reject this table's new orders first.", 409);
        const { total, taxRate, lines } = this.bill(bill);
        if (expected !== undefined && expected !== total) throw new Bad(`The bill just changed. It is now Rs. ${total}. Check it and try again.`, 409);
        this.ctx.storage.transactionSync(() => {
          if (lines.length) this.numberBill(bill.id); // empty bills get no number
          this.run("UPDATE bills SET closed_at=?, total=?, method=?, tax_rate=? WHERE id=?", Date.now(), total, method, taxRate, bill.id);
          this.run("UPDATE orders SET status='served', served_at=COALESCE(served_at,?) WHERE bill_id=? AND status='cooking'", Date.now(), bill.id);
          this.run("DELETE FROM calls WHERE table_id=?", id);
        });
        this.changed(id);
        return json(this.invoice(bill.id));
      }
      owner();
      if (action === "rename") this.run("UPDATE tables SET name=? WHERE id=?", text((await this.body(request)).name, "The table name", 30), id);
      else if (action === "newcode") this.run("UPDATE tables SET token=? WHERE id=?", randomHex(9), id);
      else if (action === "remove") {
        if (this.row("SELECT 1 AS x FROM bills WHERE table_id=? AND closed_at IS NULL", id)) throw new Bad("Close this table's bill first.", 409);
        this.run("DELETE FROM tables WHERE id=?", id); this.run("DELETE FROM calls WHERE table_id=?", id);
      } else throw new Bad("Not found.", 404);
      this.changed(id);
      return json({ ok: true });
    }
    if (m === "POST" && area === "tables") { owner(); this.run("INSERT INTO tables (name,token) VALUES (?,?)", text((await this.body(request)).name, "The table name", 30), randomHex(9)); this.changed(); return json({ ok: true }); }

    if (m === "POST" && area === "items" && action === "available") { this.run("UPDATE items SET available=? WHERE id=?", (await this.body(request)).available ? 1 : 0, id); this.menuChanged(); return json({ ok: true }); }
    if (area === "items" && m === "POST") {
      owner();
      const b = await this.body(request), name = text(b.name, "The name", 60), category = text(b.category, "The section", 40);
      if (!Number.isInteger(b.price) || b.price < 0 || b.price > 1000000) throw new Bad("The price must be a whole number.");
      const kind = ["v", "e", "n"].includes(b.kind) ? b.kind : "", about = String(b.description || "").trim().slice(0, 120);
      if (idText) this.run("UPDATE items SET category=?,name=?,price=?,kind=?,description=? WHERE id=?", category, name, b.price, kind, about, id);
      else { // goes after the last dish of its section
        const at = this.row("SELECT MAX(sort) AS s FROM items WHERE category=?", category).s ?? this.row("SELECT MAX(sort)+1 AS s FROM items").s ?? 0;
        this.run("INSERT INTO items (category,name,price,kind,description,sort) VALUES (?,?,?,?,?,?)", category, name, b.price, kind, about, at);
      }
      this.menuChanged();
      return json({ ok: true });
    }
    if (area === "items" && m === "DELETE") { owner(); this.run("DELETE FROM items WHERE id=?", id); this.run("DELETE FROM photos WHERE item_id=?", id); this.menuChanged(); return json({ ok: true }); }
    if (area === "photos" && m === "PUT") {
      owner();
      const data = new Uint8Array(await request.arrayBuffer());
      if (data.length > 400000 || data[0] !== 0xff || data[1] !== 0xd8) throw new Bad("That photo didn't work. Try another one.");
      if (!this.row("SELECT 1 AS x FROM items WHERE id=?", id)) throw new Bad("No such dish.", 404);
      this.run("INSERT INTO photos VALUES (?,?) ON CONFLICT(item_id) DO UPDATE SET data=excluded.data", id, data);
      this.run("UPDATE items SET photo=? WHERE id=?", Date.now(), id);
      this.menuChanged();
      return json({ ok: true });
    }

    if (m === "GET" && area === "invoice") return json(this.invoice(id));
    if (m === "GET" && area === "settings") { owner(); return json(this.settings()); }
    if (m === "POST" && area === "settings") { owner(); return this.saveSettings(await this.body(request)); }
    if (m === "GET" && area === "feedback") { owner(); return json({ ...this.row("SELECT COUNT(*) AS count, AVG(stars) AS average FROM feedback"),
      list: this.rows("SELECT f.bill_id AS id, b.number, f.table_name AS \"table\", f.stars, f.comment, f.at FROM feedback f JOIN bills b ON b.id=f.bill_id ORDER BY f.at DESC LIMIT 200") }); }
    if (m === "GET" && area === "sales") { owner(); return json(this.sales()); }
    if (m === "GET" && area === "day") { owner(); return json(this.day(idText || "")); }
    if (m === "GET" && area === "bills") { this.need("bill"); return json(this.paidBills(midnight(), Date.now() + DAY)); } // today's, so the counter can print one again
    if (m === "GET" && area === "export") { owner(); return this.csv(); }
    if (m === "POST" && area === "password") {
      owner();
      await this.setPassword((await this.body(request)).password);
      return this.login("owner", is.owner.expires > Date.now() + OWNER);
    }
    if (m === "POST" && area === "counters") { owner(); this.closeCounters(); return json({ ok: true }); }
    throw new Bad("Not found.", 404);
  }

  saveSettings(b) {
    const s = this.settings(), number = (v, label) => { const t = String(v ?? "").trim(); if (!/^[0-9A-Za-z \/-]{0,30}$/.test(t)) throw new Bad(`${label} can only have letters and numbers.`); return t; };
    if ("pan" in b) s.pan = number(b.pan, "The PAN");
    if ("vat" in b) s.vat = number(b.vat, "The VAT number");
    if ("taxRate" in b) { s.taxRate = Number(b.taxRate); if (!(s.taxRate >= 0 && s.taxRate <= 50)) throw new Bad("The tax must be a number from 0 to 50."); }
    if ("review" in b) {
      s.review = String(b.review ?? "").trim();
      if (s.review && !(URL.canParse(s.review) && new URL(s.review).protocol === "https:" && s.review.length <= 500)) throw new Bad("Paste the whole link. It starts with https://");
    }
    for (const k of SWITCHES) if (k in b) { if (typeof b[k] !== "boolean") throw new Bad("Bad request."); s[k] = b[k]; }
    if (!s.waiter) this.run("DELETE FROM calls"); // or an old call would come back when it is turned on again
    this.setMeta("settings", JSON.stringify(s));
    this.changed(); for (const t of this.rows("SELECT id FROM tables")) this.tell("table:" + t.id, this.tableView(t.id));
    return json(s);
  }

  paidBills(from, to) { return this.rows("SELECT id,number,table_name AS \"table\",closed_at AS at,total,method FROM bills WHERE closed_at>=? AND closed_at<? AND number IS NOT NULL ORDER BY closed_at DESC", from, to); }
  // Every day there has been, newest first, and what sold in the last 30 days.
  sales() {
    const since = midnight() - 29 * DAY, day = `date((closed_at+${NPT})/1000,'unixepoch')`;
    return {
      today: new Date(Date.now() + NPT).toISOString().slice(0, 10),
      days: this.rows(`SELECT ${day} AS day, COUNT(*) AS bills, SUM(total) AS total FROM bills WHERE closed_at IS NOT NULL AND number IS NOT NULL GROUP BY day ORDER BY day DESC`),
      top: this.dishes(since, Date.now() + DAY).slice(0, 12),
      hours: this.hours(since, Date.now() + DAY),
    };
  }
  dishes(from, to) {
    return this.rows(`SELECT l.name, SUM(l.qty) AS qty, SUM(l.qty*l.price) AS total FROM bills b JOIN orders o ON o.bill_id=b.id JOIN lines l ON l.order_id=o.id
      WHERE b.closed_at>=? AND b.closed_at<? AND l.removed=0 AND o.status IN ('cooking','served') GROUP BY l.name ORDER BY qty DESC, total DESC, l.name`, from, to);
  }
  hours(from, to) {
    return this.rows(`SELECT CAST(strftime('%H',(created_at+${NPT})/1000,'unixepoch') AS INTEGER) AS hour, COUNT(*) AS orders FROM orders
      WHERE created_at>=? AND created_at<? AND status<>'rejected' GROUP BY hour ORDER BY hour`, from, to);
  }
  // Everything that happened on one day in Nepal, written 2027-01-31.
  day(name) {
    const utc = /^\d{4}-\d\d-\d\d$/.test(name) ? Date.parse(name + "T00:00:00Z") : NaN;
    if (!(utc > 0) || new Date(utc).toISOString().slice(0, 10) !== name) throw new Bad("Choose a day.");
    const from = utc - NPT, to = from + DAY, bills = this.paidBills(from, to), full = this.rows("SELECT * FROM bills WHERE closed_at>=? AND closed_at<? AND number IS NOT NULL", from, to).map((b) => this.bill(b));
    const add = (k) => full.reduce((n, b) => n + b[k], 0), ways = new Map();
    for (const b of bills) { const w = ways.get(b.method) || { method: b.method, bills: 0, total: 0 }; w.bills++; w.total += b.total; ways.set(b.method, w); }
    return { day: name, bills, total: bills.reduce((n, b) => n + b.total, 0), discount: add("discount"), tax: add("tax"),
      methods: [...ways.values()].sort((a, b) => b.total - a.total), dishes: this.dishes(from, to), hours: this.hours(from, to),
      orders: this.row("SELECT COUNT(*) AS n FROM orders WHERE created_at>=? AND created_at<? AND status<>'rejected'", from, to).n,
      rejected: this.ordersWhere("o.status='rejected' AND o.created_at>=? AND o.created_at<?", from, to).map((o) => ({ id: o.id, table: o.table, at: o.at, reason: o.reason, lines: o.lines })),
      removed: this.rows(`SELECT b.table_name AS "table", b.number, l.name, l.qty, l.qty*l.price AS total, o.created_at AS at FROM lines l JOIN orders o ON o.id=l.order_id JOIN bills b ON b.id=o.bill_id
        WHERE l.removed=1 AND o.status<>'rejected' AND o.created_at>=? AND o.created_at<? ORDER BY o.created_at DESC`, from, to),
      feedback: this.settings().feedback ? this.row("SELECT COUNT(*) AS count, AVG(stars) AS average FROM feedback WHERE at>=? AND at<?", from, to) : null };
  }
  csv() {
    const cell = (v) => { const s = String(v ?? ""); return `"${(typeof v !== "number" && /^[=+\-@\t\r]/.test(s) ? "'" + s : s).replaceAll('"', '""')}"`; }; // stops spreadsheet formulas
    const rows = this.rows(`SELECT b.id, b.number, datetime((b.closed_at+${NPT})/1000,'unixepoch') AS closed, b.table_name, b.method, l.name, l.qty, l.price, l.qty*l.price AS total
      FROM bills b JOIN orders o ON o.bill_id=b.id JOIN lines l ON l.order_id=o.id WHERE b.closed_at IS NOT NULL AND l.removed=0 AND o.status IN ('cooking','served') ORDER BY b.number, l.id`);
    const out = [["Bill", "Closed (Nepal time)", "Table", "Paid by", "Item", "Quantity", "Price", "Total"], ...rows.flatMap(({ id, ...r }, i) => {
      if (rows[i + 1]?.id === id) return [Object.values(r)];
      const b = this.invoice(id), extra = (name, n) => n ? [[r.number, r.closed, r.table_name, r.method, name, 1, n, n]] : []; // after the bill's last line
      return [Object.values(r), ...extra("Discount", -b.discount), ...extra("Tax", b.tax)];
    })];
    return new Response("\ufeff" + out.map((r) => r.map(cell).join(",")).join("\r\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="sales.csv"', "cache-control": "no-store" } });
  }
}
