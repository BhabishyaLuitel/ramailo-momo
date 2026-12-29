// Live link between the guests' phones and the staff phone.
// DEMO ONLY: messages go through ntfy.sh, a free public relay. Anyone who knows TOPIC can read or
// send orders, so never put personal details here. The real app uses its own server and staff login.
export const RELAY = "https://ntfy.sh";
const TOPIC = "ramailo-30934bc3cb1f78ebec";
import { MENU } from "./menu.js";

export const TABLES = ["Cabin 11", "Cabin 12", "Cabin 13", "Cabin 14", "Table 1", "Table 2", "Table 3", "Table 4"];
export const menu = MENU.map((m, i) => ({ ...m, id: i + 1, available: 1 }));
export const orders = new Map(); // id -> { id, table, at, note, lines, status }
export const invoices = [];      // { no, table, at, lines, total, ids }

export async function send(event) {
  const res = await fetch(`${RELAY}/${TOPIC}`, { method: "POST", body: JSON.stringify(event) })
    .catch(() => { throw new Error("No internet. Check the connection and try again."); });
  if (!res.ok) throw new Error("That didn't go through. Please try again.");
}

export const sum = (lines) => lines.reduce((s, l) => s + l.price * l.qty, 0);
export function merge(list) { // the same dish from several orders becomes one line
  const m = new Map();
  for (const l of list.flatMap((o) => o.lines)) m.set(l.name, { ...l, qty: l.qty + (m.get(l.name)?.qty || 0) });
  return [...m.values()];
}
export const openOrders = (table) => [...orders.values()].filter((o) => o.table === table && (o.status === "new" || o.status === "accepted"));

function apply(e, at) {
  if (e.k === "order" && !orders.has(e.id) && TABLES.includes(e.t) && Array.isArray(e.l)) {
    // Prices come from the menu, not from the message.
    const lines = e.l.map(([i, q]) => menu[i - 1] && Number.isInteger(q) && q > 0 && q <= 50 && { name: menu[i - 1].name, price: menu[i - 1].price, qty: q }).filter(Boolean);
    if (lines.length) orders.set(e.id, { id: e.id, table: e.t, at, note: String(e.n || "").slice(0, 200), lines, status: "new" });
  } else if (e.k === "status") {
    const o = orders.get(e.id);
    if (o?.status === "new" && ["accepted", "rejected"].includes(e.s)) { o.status = e.s; o.reason = String(e.r || "").slice(0, 120); }
  } else if (e.k === "solved" && Array.isArray(e.ids)) {
    const paid = e.ids.map((id) => orders.get(id)).filter((o) => o?.status === "accepted" && o.table === e.t);
    if (!paid.length) return;
    paid.forEach((o) => { o.status = "paid"; });
    const lines = merge(paid);
    invoices.push({ no: String(invoices.length + 1).padStart(3, "0"), table: e.t, at, lines, total: sum(lines), ids: e.ids });
  }
}

// Replays today's messages, then stays connected. onchange(event, isLive) runs after each one.
export function listen(onchange, onlink) {
  const seen = new Set(), opened = Date.now() / 1000 - 5;
  const src = new EventSource(`${RELAY}/${TOPIC}/sse?since=all`);
  src.onopen = () => onlink(true);
  src.onerror = () => { onlink(false); if (src.readyState === 2) setTimeout(() => listen(onchange, onlink), 3000); };
  src.onmessage = ({ data }) => {
    let m, e;
    try { m = JSON.parse(data); if (m.event !== "message" || seen.has(m.id)) return; seen.add(m.id); e = JSON.parse(m.message); } catch { return; }
    if (!e || typeof e !== "object") return;
    apply(e, m.time * 1000);
    onchange(e, m.time >= opened);
  };
}
