# Ramailo Momo ordering app

QR table ordering for Ramailo Momo, a restaurant in Bhaktapur, Nepal. Guests scan the code on their table, order from their phone and watch the bill. Staff accept orders on a laptop at the counter or on a phone.

Read `docs/MANUAL.md` for how people use it and `docs/DESIGN.md` for how it is built and what was decided.

## Commands

- `npm run show`: run it on this computer for phones on the same Wi-Fi. On Windows, double-click `Show the app.bat`.
- `npm run dev`: run it at http://localhost:8787/staff. Needs `.dev.vars` with `SETUP_CODE=` and 12 or more characters.
- `npm test`: starts a real local server and checks ordering, billing, logins and safety. Run it after every change to `src/`.
- Pushing to `main` deploys, once Cloudflare is connected to the repository.

## Where things are

- `src/index.js`: front door. `src/restaurant.js`: all data and rules (one Durable Object with SQLite). `src/secure.js`: passwords. `src/menu.js`: starting menu only.
- `public/guest.js`, `public/staff.js`, `public/common.js`, `public/style.css`: plain JavaScript and CSS, no build step.
- `public/scene.svg` and `public/art.svg`: original drawings. `art/make-pictures.py` makes `art.svg`.
- `demo/`: a copy of the first demo. Don't build on it.

## Rules

- Prices and totals always come from the server, never from a guest's phone.
- An order joins the bill only after staff accept it. Rejecting needs a reason.
- Guests give no name, phone number or login. Ask before adding anything that collects personal data.
- Bills must say "not a tax invoice". This is not IRD-approved billing software.
- Never put passwords, `SETUP_CODE` or `.dev.vars` in git. The repository is public.
- Change the database only by adding to the end of `MIGRATIONS`. Never edit an old entry.
- Show text with `h()` in `common.js`, never `innerHTML`, so nobody can inject code through a note or a dish name.
- It must work on a cheap Android phone and on a laptop. Check both widths, about 390 and 1366 pixels.
- Colours are black, red and maroon with gold. The owner asked for lots of pictures and a scene.
- Use simple words on screen. Staff are not computer people.

## Where it stands

- Built and tested on simulated devices: guest ordering, staff board, bills, sales, menu editing, photos, QR cards.
- There are four cabins: 11, 12, 13 and 14. The owner adds other tables in the app.
- Still to do: put it on Cloudflare, add real food photos, print the cards, and try it for three days.
- For later: membership (always optional), discount schemes, online payment, alerts while the page is closed, moving a bill to another table.
