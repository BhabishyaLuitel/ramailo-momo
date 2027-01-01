// Starts a throwaway copy of the app for the tests, with its own data folder.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const id = () => crypto.randomUUID().replaceAll("-", "");
export function app(port) {
  const base = `http://localhost:${port}`, dir = mkdtempSync(join(tmpdir(), "ramailo-"));
  let server;
  async function call(path, { method = "GET", data, cookie, origin = base } = {}) {
    const res = await fetch(`${base}/api/${path}`, { method, body: data && JSON.stringify(data), headers: { origin, ...(cookie && { cookie }) } });
    const body = await res.text();
    let out; try { out = JSON.parse(body); } catch { out = body; }
    return { status: res.status, out, cookie: res.headers.get("set-cookie")?.split(";")[0], res };
  }
  return {
    base, call, post: (path, data, cookie) => call(path, { method: "POST", data: data || {}, cookie }),
    async start() {
      server = spawn(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "dev", "--port", port, "--persist-to", dir, "--var", "SETUP_CODE:setup-code-123"], { stdio: "ignore", detached: process.platform !== "win32" });
      for (let i = 0; i < 90; i++) { try { if ((await fetch(base + "/api/menu")).ok) return; } catch {} await new Promise((r) => setTimeout(r, 500)); }
      throw new Error("server did not start");
    },
    stop() {
      if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"]); else process.kill(-server.pid);
      try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
    },
  };
}
