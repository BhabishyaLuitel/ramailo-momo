// Live link between the guests' phones and the staff phone.
// DEMO ONLY: messages go through public MQTT test servers. Anyone who knows TOPIC can read or send
// orders, so never put personal details here. The real app uses its own server and staff login.
// Every message goes through all of these at once, so one server being down doesn't matter.
const SERVERS = ["wss://broker.emqx.io:8084/mqtt", "wss://broker.hivemq.com:8884/mqtt", "wss://mqtt.eclipseprojects.io:443/mqtt"];
const TOPIC = "ramailo-30934bc3cb1f78ebec/v2";
import { MENU } from "./menu.js";

export const TABLES = ["Cabin 11", "Cabin 12", "Cabin 13", "Cabin 14", "Table 1", "Table 2", "Table 3", "Table 4"];
export const menu = MENU.map((m, i) => ({ ...m, id: i + 1, available: 1 }));
export const orders = new Map(); // id -> { id, table, at, note, lines, status }
export const invoices = [];      // { no, table, at, lines, total, ids }

const events = new Map(); // key -> event. Each event has its own key, so repeats are harmless.
let clients = [];

export function send(event) {
  const e = { ...event, at: Date.now() }, key = `${e.k}/${e.id || e.ids[0]}`;
  // Kept on the servers for 12 hours, so a phone that opens the page later still sees it.
  const options = { qos: 1, retain: true, properties: { messageExpiryInterval: 43200 } };
  const up = clients.filter((c) => c.connected);
  if (!up.length) return Promise.reject(new Error("Not connected. Check the internet and try again."));
  const late = new Promise((_, no) => setTimeout(() => no(new Error("That didn't go through. Please try again.")), 8000));
  return Promise.race([late, Promise.any(up.map((c) => c.publishAsync(`${TOPIC}/${key}`, JSON.stringify(e), options)))
    .catch(() => { throw new Error("That didn't go through. Please try again."); })]);
}

export const sum = (lines) => lines.reduce((s, l) => s + l.price * l.qty, 0);
export function merge(list) { // the same dish from several orders becomes one line
  const m = new Map();
  for (const l of list.flatMap((o) => o.lines)) m.set(l.name, { ...l, qty: l.qty + (m.get(l.name)?.qty || 0) });
  return [...m.values()];
}
export const openOrders = (table) => [...orders.values()].filter((o) => o.table === table && (o.status === "new" || o.status === "accepted"));

// Works everything out again from the events, so the order they arrive in doesn't matter.
function rebuild() {
  orders.clear(); invoices.length = 0;
  const all = [...events.values()].sort((a, b) => a.at - b.at);
  for (const e of all.filter((e) => e.k === "order")) {
    if (!TABLES.includes(e.t) || !Array.isArray(e.l)) continue;
    // Prices come from the menu, not from the message.
    const lines = e.l.map(([i, q]) => menu[i - 1] && Number.isInteger(q) && q > 0 && q <= 50 && { name: menu[i - 1].name, price: menu[i - 1].price, qty: q }).filter(Boolean);
    if (lines.length) orders.set(e.id, { id: e.id, table: e.t, at: e.at, note: String(e.n || "").slice(0, 200), lines, status: "new" });
  }
  for (const e of all.filter((e) => e.k === "status")) {
    const o = orders.get(e.id);
    if (o && ["accepted", "rejected"].includes(e.s)) { o.status = e.s; o.reason = String(e.r || "").slice(0, 120); }
  }
  for (const e of all.filter((e) => e.k === "solved" && Array.isArray(e.ids))) {
    const paid = e.ids.map((id) => orders.get(id)).filter((o) => o?.status === "accepted" && o.table === e.t);
    if (!paid.length) continue;
    paid.forEach((o) => { o.status = "paid"; });
    const lines = merge(paid);
    invoices.push({ no: String(invoices.length + 1).padStart(3, "0"), table: e.t, at: e.at, lines, total: sum(lines), ids: e.ids });
  }
}

// onchange(event, isLive) runs once for each new event. Old events come first when the page opens.
export function listen(onchange, onlink) {
  const link = () => onlink(clients.some((c) => c.connected));
  clients = SERVERS.map((url) => {
    const c = mqtt.connect(url, { protocolVersion: 5, reconnectPeriod: 2000, connectTimeout: 8000, resubscribe: true });
    c.on("connect", () => { c.subscribe(`${TOPIC}/#`, { qos: 1 }); link(); });
    c.on("close", link); c.on("error", () => {});
    c.on("message", (topic, payload, packet) => {
      const key = topic.slice(TOPIC.length + 1);
      if (events.has(key)) return;
      let e;
      try { e = JSON.parse(payload.toString()); } catch { return; }
      if (!e || typeof e !== "object" || typeof e.at !== "number" || Date.now() - e.at > 43200000) return;
      events.set(key, e); rebuild();
      onchange(e, !packet.retain);
    });
    return c;
  });
  setTimeout(link, 2500);
}
