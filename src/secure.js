const enc = new TextEncoder();
const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
export const randomHex = (bytes) => hex(crypto.getRandomValues(new Uint8Array(bytes)));
export const newSalt = () => randomHex(16);
export const sha256 = async (s) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));

// 100,000 rounds is the most Cloudflare allows in one go, so six goes are chained to reach 600,000.
// pepper is the SETUP_CODE secret, kept outside the database: a stolen database alone can't be used to guess passwords.
export async function hashPassword(password, salt, pepper) {
  if (!pepper) throw new Error("Set the SETUP_CODE secret");
  const seed = await crypto.subtle.importKey("raw", enc.encode(pepper), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  let key = await crypto.subtle.sign("HMAC", seed, enc.encode(password));
  for (let i = 0; i < 6; i++) {
    const k = await crypto.subtle.importKey("raw", key, "PBKDF2", false, ["deriveBits"]);
    key = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt + i), iterations: 100000 }, k, 256);
  }
  return hex(key);
}
export function sameText(a, b) { // takes the same time whether or not the texts match
  const x = enc.encode(a), y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i % (y.length || 1)];
  return diff === 0;
}
