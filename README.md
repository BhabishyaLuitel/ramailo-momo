# Ramailo Momo ordering

Guests scan the QR code on their table, see the menu and order from their phone. Staff take orders on the counter laptop. The bill adds itself up.

| Page | For |
|---|---|
| `/?t=...` | Guests. Each table's QR code opens its own link. |
| `/staff` | The counter laptop, for all staff. No password after the owner turns it on once. |
| `/owner` | The owner, with a password. Sales for every day, menu, feedback, codes, settings. |

## Show it from a laptop

On Windows, double-click **Show the app**. Or run `npm install`, then `npm run show`. Phones on the same Wi-Fi scan the codes in **QR codes** with their own camera app.

## Put it online

1. In Cloudflare, open **Workers & Pages**, choose **Create application**, then **GitHub**, and pick this repository. Keep the suggested settings and deploy. After this, every push to `main` updates the site by itself.
2. Open the new Worker, then **Settings**, **Variables and Secrets**. Add a **Secret** named `SETUP_CODE` with at least 12 characters. Keep it somewhere safe. It is also how you get back in if the owner password is lost.
3. Open `/staff` on your new address, enter the setup code, and choose the owner password.
4. Open **QR codes** and print them. Do this from the real address.

If you change `SETUP_CODE` later, the old password stops working. Use **Forgot the password?** to set a new one.

## Work on it

Needs Node.js 22.19 or newer.

```
npm install
echo "SETUP_CODE=any-test-code-here" > .dev.vars
npm run dev      # http://localhost:8787/staff
npm test         # checks ordering, billing, logins and safety rules
```

See [the manual](docs/MANUAL.md) and [the design](docs/DESIGN.md).

## How it is built

- `src/index.js`: the front door. Refuses changes sent from other websites.
- `src/restaurant.js`: one Durable Object holds the restaurant's data (SQLite) and its live connections, so every screen updates at once.
- `src/secure.js`: password hashing.
- `src/menu.js`: the starting menu, used only the first time. After that, change the menu in the app.
- `public/`: the guest page (`guest.js`), the counter and owner pages (both `staff.js`) and shared parts (`common.js`, `style.css`). `cards.js` groups the dishes and `pictures.js` adds steam and cold drops.
- `art/photos.json`: where each dish photo came from and its licence.

To change the database, add a new entry to the end of `MIGRATIONS` in `src/restaurant.js`. Never edit an old entry.

A second restaurant needs its own object name in `src/index.js`. Each one keeps its own data.

## Limits to know

- What comes next is in [ROADMAP.md](ROADMAP.md).
- The bill is an order summary, **not a tax invoice**. Check IRD rules before using it as one.
- If the internet is down, ordering stops. Keep a paper pad ready.
- `demo/` is a copy of the first demo, which is live from the `gh-pages` branch. It uses public test servers and has no login.
