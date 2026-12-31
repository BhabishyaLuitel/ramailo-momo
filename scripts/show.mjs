// npm run show: runs the app on this computer so phones on the same Wi-Fi can use it.
import { spawn } from "node:child_process";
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

console.log("\n  Starting Ramailo Momo...\n");
const server = spawn(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "dev", "--ip", "0.0.0.0", "--port", String(port), "--show-interactive-dev-session=false", ...(address ? ["--var", `SHOW_ADDRESS:http://${address}:${port}`] : [])], { stdio: ["ignore", "ignore", "inherit"] });
process.on("SIGINT", () => server.kill());
server.on("exit", (n) => { if (n) console.error("\n  The app stopped. If another copy is already open, close it first.\n"); process.exit(n ?? 0); });

for (let i = 0; i < 120; i++) {
  try { if ((await fetch(`http://localhost:${port}/api/menu`)).ok) break; } catch {}
  await new Promise((r) => setTimeout(r, 500));
}
console.log(`  Laptop (owner):   http://localhost:${port}/staff
  Setup code:       ${code}   (only needed the first time)
${address ? `  Phones:           http://${address}:${port}   (same Wi-Fi as this laptop)
` : `  No Wi-Fi found. Connect to Wi-Fi and start again so phones can join.
`}
  If Windows asks about the firewall, press Allow.
  Keep this window open. Press Ctrl+C to stop.
`);
if (process.platform === "win32" && !process.env.NO_OPEN) spawn("cmd", ["/c", "start", "", `http://localhost:${port}/staff`]);
