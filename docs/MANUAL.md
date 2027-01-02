# Ramailo Momo manual

How guests, staff and the owner use the app. Staff share one counter laptop, which has no password. Only the owner has one. For how it is built, see [the design](DESIGN.md).

## What it does

| Who | Can do |
| --- | --- |
| Guest | Scan the table code, tap a picture to find a dish, search the menu, get help choosing, show veg dishes only, order with a note, watch the order and the bill, call the waiter for help, water, cutlery or the bill, see and print the bill, give stars and a comment after paying |
| Counter laptop, for all staff | See new orders with a ring and a notification, accept or reject with a reason, mark dishes served, add dishes for a guest, answer calls with On my way and Done, take a dish off a bill, give a discount, print a bill, close a bill as cash, QR or card, print one of today's paid bills again, mark a dish finished, stop and start orders |
| Owner | Everything staff can do, plus see every day's sales, bills, dishes and rejected orders, change the menu, prices and photos, read feedback, turn parts on or off, download sales for Excel, add tables, print codes, turn off a counter laptop and change the owner password |

These are left for later: membership, discount schemes, online payment, alerts while the page is closed, moving a bill to another table, and official tax bills.

## Staff manual

### Start of the day

1. Open the counter page on the laptop (the address ending in `/staff`). It opens without a password. The first time only, the owner types the owner password to turn it on.
2. Click **Enable sound** and allow notifications. You will hear a test ring. Without this, the laptop won’t ring. Do it again if the page is reloaded.
3. Check that the button at the top says **Taking orders**.
4. Keep the page open and the laptop plugged in all day.

### When an order comes in

1. The laptop rings and the order appears under **New orders**. It keeps ringing until someone answers.
2. Press **Accept**. The order moves to **In the kitchen** and joins the bill.
3. If you can’t make it, press **Reject** and choose a reason. The guest sees the reason.
4. When the food is on the table, press **Served**.

### When a guest calls

1. The laptop rings and a yellow bar shows the cabin, what they need and how long they have waited. It stays on top of every page.
2. Press **On my way**. The guest sees it.
3. Press **Done** when you have helped them. Each cabin has one open call at a time.

### When a guest pays

To give a discount, open **See bill**, press **Discount** and type rupees or a percent. **View or print bill** opens a copy to print before they pay.

1. Press **Paid** on their bill and choose cash, QR payment or card.
2. The finished bill appears on your screen and on the guest’s phone. The table is free again, and the next guests see nothing from this bill.

### Other things you’ll need

- **A guest doesn’t want to scan:** open **Tables**, choose the table and press **Add dishes**.
- **A dish was a mistake:** open the table, then press **Take off** beside the dish.
- **A guest wants their bill again:** open **Paid bills** and press **View**.
- **A dish has run out:** open **Menu** and press **Mark finished**. Press **Back on menu** the next day.
- **The kitchen is closing:** press **Taking orders** at the top, then **Stop orders**.
- **It says Not connected:** check the internet. Write orders on paper until it comes back, then add them from **Tables**.

## Owner manual

Press **Owner** on the counter laptop, or open the address ending in `/owner`, and type the owner password. The page closes by itself after an hour, so staff can't see it later. On your own phone, tick **Keep me logged in**.

- **Change a price or a name:** open **Menu**, find the dish and press **Edit**. Guests see the change straight away. Old bills keep the old price.
- **Add a photo:** press **Edit**, then choose a photo. Take it in daylight, from above or slightly to the side, with the dish filling the picture. Your photo replaces the borrowed one for that dish. Until you add your own, guests see free photos from the internet that show the kind of dish, not your plate.
- **See how business is going:** **Sales** opens on today: money, orders, bills, dishes sold, how people paid, discounts, rejected orders and dishes taken off a bill. Press a date or a day under **Every day** to see the same for any day. **Download for Excel** gives every sale.
- **See what guests think:** **Feedback** shows the average and every comment, with the table and time.
- **Ask for Google reviews:** open **Settings** and paste your Google review link. Every guest sees it after paying, whatever stars they give. Leave it empty to hide it.
- **Turn a part off:** in **Settings**, switch off **Call waiter**, **Bill** or **Feedback**. It disappears for guests and staff at once, and nothing is deleted. With **Bill** off, staff press **Finish** when guests leave.
- **Put a PAN, VAT number or tax on the bill:** in **Settings**. Leave them empty unless your accountant tells you to fill them in. Tax is added on top of the menu prices.
- **Add a table:** open **QR codes**, type its name and press **Add table**.
- **Someone is misusing a table’s code:** press **New code** and print that table’s card again.
- **The counter laptop is lost, sold or replaced:** open **Settings** and press **Turn off every counter laptop**. Then type your password once on the new one.
- **Someone else learned your password:** open **Settings** and change it.

### Printing the codes

Print them from the real website, not a test address. Make each code [at least 2 cm wide](https://tritonstore.com.au/qr-code-size/); 5 cm or more is easier to scan across a table. Keep the white border, avoid shiny plastic, and test each card with two phones.

## Show it from a laptop

Use this to show the app before it is on the internet.

1. Install [Node.js](https://nodejs.org) (the LTS version) if the laptop doesn't have it.
2. Double-click **Show the app**. The first time takes a few minutes. If Windows asks about the firewall, press **Allow**.
3. The staff page opens. The first time, type the setup code from the black window and choose an owner password.
4. Open **QR codes**. Scan one with a phone's own camera app. The phone must be on the same Wi-Fi as the laptop.
5. Order on the phone and press **Accept** on the laptop.

Things that are different when it runs this way:

- The counter and owner pages open only on the laptop, not on a phone.
- Scanning works from the phone's camera app, not from the button inside the page.
- The codes stop working when the black window closes, and change if the laptop joins another Wi-Fi. Don't print them for the tables.
- If the app crashes, it starts itself again in about 15 seconds. Orders are kept. Close other programs if this happens often.
- The black window says **A phone has connected** when the first phone gets through.
- If a phone can't open the page, check it is on the same Wi-Fi and not on mobile data. The Wi-Fi may also be blocking phones from reaching the laptop. Turn on a phone's hotspot, connect the laptop to it and start again.
- Orders and passwords stay on the laptop, in the `.wrangler` folder. They don't move to the real website.

## Put it online

1. In Cloudflare, open **Workers & Pages**, press **Create application**, then **GitHub**, and pick the **ramailo-momo** repository. Keep the suggested settings and deploy.
2. Open the new Worker, then **Settings**, then **Variables and Secrets**. Add a **Secret** named `SETUP_CODE` with at least 12 characters, and write it down somewhere safe.
3. Open the new address with `/staff` at the end. Enter the setup code, then choose an owner password.
4. Open **QR codes** and print the four cabin cards.

If the owner password is lost, press **Forgot the password?** on the login page and use the setup code to choose new ones.

## Put it on a phone or laptop

There is nothing to install from an app store. On Android, open the staff page in Chrome, press the three dots, then **Add to Home screen**. On the laptop, open the same page in Chrome or Edge and keep it in its own window.

## Check before opening

- [ ] Every dish and price matches the printed menu
- [ ] The four cabin cards open the right cabin on two different phones
- [ ] An order from a phone makes the laptop ring
- [ ] A rejected order shows its reason on the phone
- [ ] A bill paid in cash shows the right total on both screens
- [ ] Two cabins ordering at the same time stay separate
- [ ] Ordering still works on mobile data, not only the restaurant Wi-Fi
- [ ] Staff can add an order for a guest who won’t scan
- [ ] A paper pad is beside the laptop
