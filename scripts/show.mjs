// npm run show: runs the app on this computer so phones on the same Wi-Fi can use it.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, connect } from "node:net";
import { networkInterfaces } from "node:os";

const port = 8787, inside = 8786; // phones use the first, and it is passed on to the app on the second
if (!existsSync(".dev.vars")) writeFileSync(".dev.vars", `SETUP_CODE=${randomBytes(8).toString("hex")}\n`);
const code = /^SETUP_CODE=(.*)$/m.exec(readFileSync(".dev.vars", "utf8"))?.[1].trim();

// The Wi-Fi address of this computer. Virtual adapters (WSL, VirtualBox, VPNs) come last.
const score = ({ name }) => (/wi-?fi|wlan|wireless/i.test(name) ? 0 : /virtual|vethernet|wsl|vmware|vbox|docker|tailscale|vpn|bluetooth/i.test(name) ? 2 : 1);
const findAddress = () => process.env.SHOW_IP || Object.entries(networkInterfaces()).flatMap(([name, list]) => list.filter((a) => a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254.")).map((a) => ({ name, address: a.address }))).sort((a, b) => score(a) - score(b))[0]?.address;
let address = findAddress();

const alive = () => fetch(`http://localhost:${port}/api/menu`, { signal: AbortSignal.timeout(8000) }).then((r) => r.ok, () => false);
if (await alive()) { console.log(`\n  The app is already running: http://localhost:${port}/staff\n`); process.exit(0); }
console.log("\n  Starting Ramailo Momo...\n");
// Windows can block phones from the app's own program when the folder is on a USB drive, even after pressing Allow.
// So Node.js answers the phones and passes everything on. The app itself can only be reached from this computer.
let phone = false;
const gate = createServer((from) => {
  const to = connect(inside, "127.0.0.1"), end = () => { from.destroy(); to.destroy(); }, who = from.remoteAddress?.replace("::ffff:", "");
  if (!phone && who && !/^127\.|^::1$/.test(who) && who !== address) { phone = true; console.log("  A phone has connected. It works.\n"); }
  from.on("error", end).on("close", end); to.on("error", end).on("close", end);
  from.pipe(to).pipe(from);
});
gate.on("error", (e) => { console.error(e.code === "EADDRINUSE" ? "\n  Another program is using port 8787. Close the other black window and try again.\n" : e.message); process.exit(1); });
await new Promise((ok) => gate.listen(port, "0.0.0.0", ok));

let server, started = false, closing = false;
const start = () => { server = spawn(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "dev", "--ip", "127.0.0.1", "--port", String(inside), "--show-interactive-dev-session=false", ...(address ? ["--var", `SHOW_ADDRESS:http://${address}:${port}`] : [])], { stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, WRANGLER_HIDE_BANNER: "true" } }); };
const stop = () => { if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"]); else server.kill(); };
process.on("SIGINT", () => { closing = true; stop(); process.exit(0); });
start();
// If the app stops or freezes, for example when the laptop runs out of memory, start it again. Orders are saved on disk.
let missed = 0;
setInterval(async () => {
  if (!started || closing) return;
  const now = findAddress();
  if (now && now !== address) { // the codes carry the address, so they have to change with it
    address = now; console.log(`  The Wi-Fi address changed. Phones now use http://${address}:${port}. Scan the codes on the screen again.`);
    stop(); missed = -3; start(); return;
  }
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
console.log(`  Counter laptop:   http://localhost:${port}/staff
  Owner page:       http://localhost:${port}/owner
  Setup code:       ${code}   (only needed the first time)
${address ? `  Phones:           http://${address}:${port}   (same Wi-Fi as this laptop)
` : `  No Wi-Fi found. Connect to Wi-Fi and start again so phones can join.
`}
  If Windows asks about the firewall, press Allow.
  Keep this window open. Press Ctrl+C to stop.
`);
if (process.platform === "win32" && !process.env.NO_OPEN) spawn("cmd", ["/c", "start", "", `http://localhost:${port}/staff`]);
