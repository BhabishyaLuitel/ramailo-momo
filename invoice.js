import { h, rs } from "./common.js";
const when = (t) => new Date(t).toLocaleString("en-GB", { timeZone: "Asia/Kathmandu", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
export const line = (l, price = true) => h("li", {}, h("b", { class: "num" }, l.qty + " ×"), h("span", {}, l.name), price && h("span", { class: "num" }, rs(l.price * l.qty)));
export const total = (label, n) => h("div", { class: "total" }, h("span", {}, label), h("span", { class: "num" }, rs(n)));
export const invoice = (v) => h("div", { class: "invoice" }, h("h2", {}, "Ramailo Momo"),
  h("div", { class: "meta" }, h("div", {}, h("b", {}, "Invoice " + v.no), h("div", { class: "soft" }, when(v.at))), h("b", {}, v.table)),
  h("ul", { class: "lines" }, v.lines.map((l) => line(l))), total("Total", v.total),
  h("p", { class: "paid" }, "Paid. Dhanyabaad!"), h("p", { class: "soft", style: "text-align:center;font-size:.85rem;margin-top:8px" }, "Demo receipt, not a tax bill"));
