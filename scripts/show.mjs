// npm run show: runs the app on this computer so phones on the same Wi-Fi can use it.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { networkInterfaces } from "node:os";

const port = 8787;
if (!existsSync(".dev.vars")) writeFileSync(".dev.vars", `SETUP_CODE=${randomBytes(8).toString("hex")}\n`);
const code = /^SETUP_CODE=(.*)$/m.exec(readFileSync(".dev.vars", "utf8"))?.[1].trim();

// The Wi-Fi address of this computer. Virtual adapters (WSL, VirtualBox, VPNs) come last.
const found = Object.entries(networkInterfaces()).flatMap(([name, list]) => list.filter((a) => a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254.")).map((a) => ({ name, address: a.address })));
const score = ({ name }) => (/wi-?fi|wlan|wireless/i.test(name) ? 0 : /virtual|vethernet|wsl|vmware|vbox|docker|tailscale|vpn|bluetooth/i.test(name) ? 2 : 1);
found.sort((a, b) => score(a) - score(b));
const address = process.env.SHOW_IP || found[0]?.address;

const alive = () => fetch(`http://localhost:${port}/api/menu`, { signal: AbortSignal.timeout(8000) }).then((r) => r.ok, () => false);
if (await alive()) { console.log(`\n  The app is already running: http://localhost:${port}/staff\n`); process.exit(0); }
console.log("\n  Starting Ramailo Momo...\n");
let server, started = false, closing = false;
const start = () => { server = spawn(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "dev", "--ip", "0.0.0.0", "--port", String(port), "--show-interactive-dev-session=false", ...(address ? ["--var", `SHOW_ADDRESS:http://${address}:${port}`] : [])], { stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, WRANGLER_HIDE_BANNER: "true" } }); };
const stop = () => { if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"]); else server.kill(); };
process.on("SIGINT", () => { closing = true; stop(); process.exit(0); });
start();
// If the app stops or freezes, for example when the laptop runs out of memory, start it again. Orders are saved on disk.
let missed = 0;
setInterval(async () => {
  if (!started || closing) return;
  missed = await alive() ? 0 : missed + 1;
  if (missed < 2 && server.exitCode === null) return;
  console.log("  The app stopped answering. Starting it again...");
  stop(); missed = -3; start(); // gives it time to start
}, 5000);

for (let i = 0; i < 120; i++) {
  if (started = await alive()) break;
  if (server.exitCode !== null) break;
  await new Promise((r) => setTimeout(r, 500));
}
if (!started) { console.error("\n  The app did not start. Close other programs and try again.\n"); stop(); process.exit(1); }
console.log(`  Laptop (owner):   http://localhost:${port}/staff
  Setup code:       ${code}   (only needed the first time)
${address ? `  Phones:           http://${address}:${port}   (same Wi-Fi as this laptop)
` : `  No Wi-Fi found. Connect to Wi-Fi and start again so phones can join.
`}
  If Windows asks about the firewall, press Allow.
  Keep this window open. Press Ctrl+C to stop.
`);
if (process.platform === "win32" && !process.env.NO_OPEN) spawn("cmd", ["/c", "start", "", `http://localhost:${port}/staff`]);
