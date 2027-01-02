# Ramailo Momo ordering app

QR table ordering for Ramailo Momo, a restaurant in Bhaktapur, Nepal. Guests scan the code on their table, order from their phone and watch the bill. Staff accept orders on one laptop at the counter. The owner has a separate page.

Read `docs/MANUAL.md` for how people use it and `docs/DESIGN.md` for how it is built and what was decided.

## Commands

- `npm run show`: run it on this computer for phones on the same Wi-Fi. On Windows, double-click `Show the app.bat`.
- `npm run dev`: run it at http://localhost:8787/staff. Needs `.dev.vars` with `SETUP_CODE=` and 12 or more characters.
- `npm test`: starts a real local server and checks ordering, billing, logins and safety. Run it after every change to `src/`.
- Pushing to `main` deploys, once Cloudflare is connected to the repository.

## Where things are

- `src/index.js`: front door. `src/restaurant.js`: all data and rules (one Durable Object with SQLite). `src/secure.js`: passwords. `src/menu.js`: starting menu only.
- `public/guest.js`, `public/staff.js`, `public/common.js`, `public/style.css`: plain JavaScript and CSS, no build step.
- `public/staff.js` runs two pages: `/staff` is the counter laptop, with no password after the owner turns it on once; `/owner` needs the owner password. There is no staff password.
- `public/cards.js`: groups the dishes into six boxes, then at most six boxes inside each, then a card with every variant. It also forgives spelling in search, and picks for Help me choose. `public/pictures.js`: steam and cold drops. `public/taste.js`: a short taste line for each kind of dish.
- A photo named after a dish (`buff-steam-momo.webp`) is used for that dish. Without one, the photo of its kind (`steam-momo.webp`) is used.
- `public/food/`: dish photos. Their sources are in `art/photos.json`. After changing it, run `python art/make-photos.py` to remake `public/food.js` and `public/credits.html`.
- `public/logo/`: the moving logo, cut into parts from `art/logo/logo.jpg` by `art/make-logo.py`. `logo("A")` to `logo("F")` in `common.js` are the six moves: A top bar, B scan page and thank you, C order sent, D opening, E owner login, F loading.
- `demo/`: a copy of the first demo. Don't build on it.

## Rules

- Prices and totals always come from the server, never from a guest's phone.
- An order joins the bill only after staff accept it. Rejecting needs a reason.
- Guests give no name, phone number or login. Ask before adding anything that collects personal data.
- Bills are titled "Bill" and must say "not a tax invoice". PAN, VAT number and tax stay empty unless the owner fills them in. This is not IRD-approved billing software.
- Never put passwords, `SETUP_CODE` or `.dev.vars` in git. The repository is public.
- Change the database only by adding to the end of `MIGRATIONS`. Never edit an old entry.
- Show text with `h()` in `common.js`, never `innerHTML`, so nobody can inject code through a note or a dish name.
- Keep the one-time step that turns on a counter laptop: the website is public. Sales totals belong on the owner page only.
- It must work on a cheap Android phone and on a laptop. Check both widths, about 390 and 1366 pixels.
- Colours come from the logo: maroon top bars with a gold line, red boxes and buttons, cream pages. They are the variables at the top of `style.css`; use those, not new colours. Don't copy Coca-Cola's logo or lettering. The owner asked for real dish photos, never drawings or cartoons of food, and small animations.
- Steam must rise from the food in the photo, not the background, and only on dishes served steaming. Cold drops sit only on the glass.
- Photos from the internet must be CC0, public domain, CC BY or CC BY-SA, and credited in `art/photos.json`.
- Any dish takes 4 taps or fewer to add. No screen has more than six boxes, and guests should not need to scroll on a phone.
- Stars come only from the restaurant's own guests, after they pay. Don't add ratings from other places.
- Use simple words on screen. Staff are not computer people.

## Where it stands

- Built and tested on simulated devices: guest ordering, staff board, calls, bills, discounts, feedback, sales, menu editing, photos, QR cards.
- There are four cabins: 11, 12, 13 and 14. The owner adds other tables in the app.
- Still to do: put it on Cloudflare, replace the borrowed photos with the restaurant's own, print the cards, and try it for three days.
- Call waiter, Bill and Feedback each have an owner switch in Settings. The server must refuse a part that is off.
- What comes later is in `ROADMAP.md`. Don't build it without asking.
