// Front door. Static pages are served from /public; everything under /api/ goes to the
// restaurant's own Durable Object, which holds its data and its live connections.
export { Restaurant } from "./restaurant.js";

const SECURITY = { "x-content-type-options": "nosniff", "referrer-policy": "same-origin" };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return new Response("Not found", { status: 404 });

    // Browsers send Origin on every change and every live connection. Refuse other sites.
    const origin = request.headers.get("origin");
    const live = request.headers.get("upgrade") === "websocket";
    if ((live || request.method !== "GET") && origin !== url.origin)
      return Response.json({ error: "Open the restaurant's own page to do this." }, { status: 403 });

    const photo = request.method === "GET" && url.pathname.startsWith("/api/photo/");
    if (photo) {
      const hit = await caches.default.match(request);
      if (hit) return hit;
    }
    // One object per restaurant. A second restaurant would get its own name here, and its own data.
    const restaurant = env.RESTAURANT.get(env.RESTAURANT.idFromName("main"));
    const res = await restaurant.fetch(request);
    if (live) return res;
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(SECURITY)) out.headers.set(k, v);
    if (photo && res.ok) ctx.waitUntil(caches.default.put(request, out.clone()));
    return out;
  },
};
