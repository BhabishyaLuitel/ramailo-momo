// Dish pictures with a little life. Steam leaves the food itself and water beads sit on the glass:
// food.js says where the food or the glass is in each photo, and how much a dish steams (0 to 3).
import { h, art } from "/common.js";
import { FOOD } from "/food.js";

// Best picture first: this very dish ("buff-steam-momo"), then its kind ("steam-momo").
const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const SAME = { "egg-boil": "boiled-eggs", "egg-poach": "fried-egg", "toast-with-jam": "jam-toast", "badam-sandheko": "peanuts" };
const own = (item) => slug(item.name.replace(/\(.*?\)/g, ""));
export const photoOf = (card, item) => item ? [own(item), SAME[own(item)], item.of.pic].find((n) => FOOD[n] && !(item.kind === "v" && FOOD[n].meat)) : card.pic;

const scenes = new WeakMap(), showing = new Set();
const still = matchMedia("(prefers-reduced-motion: reduce)");

export function picture(card, item, big = false) {
  const photo = item?.photo ? item : null; // the owner's own photo of a dish always wins
  const name = photoOf(card, item), about = FOOD[name];
  const src = photo ? `/api/photo/${photo.id}?v=${photo.photo}` : about && `/food/${name}.webp`;
  const box = h("span", { class: "pic", "aria-hidden": "true" });
  const drawn = () => art(item?.category || card.items?.[0].category || card.name);
  if (!src) { box.append(drawn()); return box; }
  const canvas = h("canvas");
  box.append(h("img", { src, srcset: photo ? null : `/food/small/${name}.webp 480w, ${src} 1080w`, sizes: photo ? null : big ? "(max-width: 560px) 100vw, 512px" : "(max-width: 700px) 50vw, 300px", alt: "", loading: "lazy", width: 720, height: 540, onerror: (e) => { e.target.replaceWith(drawn()); canvas.remove(); showing.delete(box); scenes.delete(box); } }));
  // In the owner's photo nobody has marked the food, so steam starts a little below the middle, and there are no beads.
  if (about?.steam) { box.append(canvas); scenes.set(box, steam(canvas, photo ? [.5, .55, .45] : about.food, about.steam)); }
  else if (about?.glass && !photo) { box.append(canvas); scenes.set(box, beads(canvas, about.glass)); }
  return box;
}

// Photos are trimmed to fit their frame. This turns a spot in the photo into a spot in the frame.
function fit(canvas, sharp) {
  const W = canvas.clientWidth, H = canvas.clientHeight;
  if (!W || !H) return null;
  if (canvas.width !== Math.round(W * sharp)) { canvas.width = Math.round(W * sharp); canvas.height = Math.round(H * sharp); }
  const c = canvas.getContext("2d"), w = Math.max(W, H * 4 / 3), tall = w * 3 / 4;
  c.setTransform(sharp, 0, 0, sharp, 0, 0); c.clearRect(0, 0, W, H);
  return { c, W, H, w, x: (f) => (W - w) / 2 + f * w, y: (f) => (H - tall) / 2 + f * tall };
}

/* ---------- steam ---------- */
let wisps;
function makeWisps() { // three soft, torn puffs of cloud, made once
  const S = 96;
  return [1, 2, 3].map((seed) => {
    const grid = Array.from({ length: 1024 }, (_, i) => { const v = Math.sin((i + 1) * 127.1 * seed + seed * 311.7) * 43758.5453; return v - Math.floor(v); });
    const at = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), p = (a, b) => grid[((a & 31) + (b & 31) * 32)]; return (p(i, j) * (1 - u) + p(i + 1, j) * u) * (1 - v) + (p(i, j + 1) * (1 - u) + p(i + 1, j + 1) * u) * v; };
    const c = h("canvas", { width: S, height: S }), x = c.getContext("2d"), img = x.createImageData(S, S);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const u = i / S * 2 - 1, v = j / S * 2 - 1, bend = at(i / 22, j / 30) * 2.2;
      const n = at(i / 13 + bend, j / 24 + bend) * .6 + at(i / 6 + bend, j / 11) * .4, edge = Math.max(0, 1 - Math.hypot(u, v));
      img.data.set([255, 255, 255, 255 * Math.min(1, edge * edge * 2.6) * Math.max(0, Math.min(1, (n - .3) * 2.6))], (j * S + i) * 4);
    }
    x.putImageData(img, 0, 0);
    return c;
  });
}
function steam(canvas, [fx, fy, fw], strength) {
  wisps ??= makeWisps();
  const many = [0, 7, 13, 18][strength], reach = [0, .36, .52, .66][strength], thick = [0, .55, .85, 1][strength];
  const born = (p, age) => Object.assign(p, { age, life: 2.6 + Math.random() * 2.2, from: Math.random() - .5, back: Math.random() - .5, size: .55 + Math.random() * .6, lean: (Math.random() - .5) * .5, sway: Math.random() * 6.3, spin: (Math.random() - .5) * .9, turn: Math.random() * 6.3, look: Math.floor(Math.random() * 3) });
  const puffs = Array.from({ length: many }, () => { const p = born({}, 0); p.age = Math.random() * p.life; return p; });
  return (dt) => {
    const f = fit(canvas, .8);
    if (!f) return;
    for (const p of puffs) {
      p.age += dt; if (p.age > p.life) born(p, 0);
      const t = p.age / p.life, wide = fw * f.w;
      // Starts small and low on the food, then rises, spreads, curls and thins out.
      const x = f.x(fx) + p.from * wide * .75 + (Math.sin(p.sway + t * 4.2) * .07 + p.lean * t * t) * wide;
      const y = f.y(fy) + p.back * wide * .3 - Math.pow(t, .85) * reach * f.H, size = wide * p.size * (.28 + t * .72);
      f.c.globalAlpha = thick * Math.min(1, t * 5) * Math.pow(1 - t, 1.15);
      f.c.save(); f.c.translate(x, y); f.c.rotate(Math.sin(p.turn) * .5 + p.spin * t); f.c.drawImage(wisps[p.look], -size / 2, -size * .85, size, size * 1.7); f.c.restore();
    }
    f.c.globalAlpha = 1;
  };
}

/* ---------- cold ---------- */
function bead(c, x, y, r) {
  const g = c.createRadialGradient(x - r * .35, y - r * .4, r * .05, x, y, r);
  g.addColorStop(0, "rgb(255 255 255 / .95)"); g.addColorStop(.35, "rgb(255 255 255 / .35)"); g.addColorStop(.8, "rgb(225 240 248 / .22)"); g.addColorStop(1, "rgb(40 70 90 / .4)");
  c.fillStyle = g; c.beginPath(); c.ellipse(x, y, r * .9, r, 0, 0, 7); c.fill();
}
function beads(canvas, [l, t, r, b]) {
  const small = Array.from({ length: 46 }, () => ({ x: .1 + Math.random() * .8, y: .12 + Math.random() * .82, r: .5 + Math.random() ** 3 * 1.5, grown: Math.random() }));
  const begin = (d, wait) => Object.assign(d, { x: .16 + Math.random() * .68, y: .15 + Math.random() * .25, r: 1.5 + Math.random() * .8, wait, speed: 0 });
  const runs = [0, 1].map((i) => begin({}, i * 2 + Math.random() * 2));
  return (dt) => {
    const f = fit(canvas, Math.min(2, devicePixelRatio || 1));
    if (!f) return;
    const X = (v) => f.x(l + (r - l) * v), Y = (v) => f.y(t + (b - t) * v), unit = Math.max(1.3, f.w * (r - l) * .017);
    for (const d of runs) { // a drop hangs, then slides in little slips and picks up the beads on its way
      if ((d.wait -= dt) > 0) continue;
      d.speed += (Math.random() < .04 ? -d.speed : .22 * dt); d.y += Math.max(.01, d.speed) * dt;
      for (const s of small) if (Math.abs(s.x - d.x) < .05 && Math.abs(s.y - d.y) < .03) s.grown = 0;
      if (d.y > .95) begin(d, 1 + Math.random() * 3);
    }
    for (const s of small) { s.grown = Math.min(1, s.grown + dt * .12); if (s.grown > .1) bead(f.c, X(s.x), Y(s.y), s.r * unit * s.grown); }
    for (const d of runs) if (d.wait <= .8) {
      const r2 = d.r * unit * Math.min(1, 1.2 - Math.max(0, d.wait));
      if (d.speed > .02) { f.c.strokeStyle = "rgb(255 255 255 / .22)"; f.c.lineWidth = r2 * .9; f.c.lineCap = "round"; f.c.beginPath(); f.c.moveTo(X(d.x), Y(Math.max(.12, d.y - .16))); f.c.lineTo(X(d.x), Y(d.y)); f.c.stroke(); }
      bead(f.c, X(d.x), Y(d.y), r2);
    }
  };
}

/* ---------- running it ---------- */
// One slow loop for all pictures, and only those on the screen, so a cheap phone stays quick.
let running = false, last = 0;
function loop(now) {
  if (!showing.size || still.matches) { running = false; return; }
  requestAnimationFrame(loop);
  if (now - last < 32) return;
  const dt = Math.min(.1, (now - last) / 1000); last = now;
  for (const box of showing) box.isConnected ? scenes.get(box)?.(dt) : showing.delete(box);
}
const seen = "IntersectionObserver" in globalThis && new IntersectionObserver((list) => {
  for (const e of list) if (e.isIntersecting && scenes.has(e.target)) { showing.add(e.target); if (still.matches) scenes.get(e.target)(0); } else showing.delete(e.target); // no motion wanted: one still picture
  if (showing.size && !running && !still.matches) { running = true; requestAnimationFrame(loop); }
});
export function watchPictures(root = document) {
  if (seen) root.querySelectorAll(".pic").forEach((p) => scenes.has(p) && seen.observe(p));
}
