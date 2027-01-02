# Ramailo Momo design

## How it fits together

```
Guest's phone ----\
Counter laptop ----+-- Cloudflare Worker -- Durable Object (menu, photos, orders, bills)
Owner's phone ----/
```

A guest’s order goes to the server, which shows it on the laptop and the owner’s phone together. When someone presses Accept or Paid, the guest’s phone changes too.

## Technical reference

One Cloudflare Durable Object holds the restaurant’s data and its live connections, so every screen changes at the same moment and two staff can’t close the same bill twice.

| Part | Choice | Why |
| --- | --- | --- |
| Pages | Plain HTML, CSS and JavaScript | Opens quickly on slow phones, nothing to build |
| Server | Cloudflare Worker | Free to start, no computer to look after |
| Data | SQLite inside the Durable Object | Can be [restored to any point in the last 30 days](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/) |
| Live updates | WebSockets, with a check every 6 seconds if the network blocks them | Orders appear at once |
| Owner password | Hashed, 600,000 rounds, with a secret kept outside the data | Follows [OWASP’s advice](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) |

**Data kept:** dishes, photos, tables, bills, orders, the lines on each order, staff calls, star ratings, feedback, settings and logins. Lines taken off a bill are kept and marked, so the owner’s records stay honest.

**Free limits:** Cloudflare’s free plan allows [100,000 requests a day](https://developers.cloudflare.com/durable-objects/platform/pricing/), and past a limit it stops working until the next reset at 5:45 am Nepal time.

**Growing:** a second restaurant gets its own Durable Object with its own data, so one busy place can’t slow another. That needs a small change to choose the restaurant from the web address.

**Tests:** `npm test` checks setup, permissions, ordering, billing, bad orders, live updates and password guessing.

## What was decided, and why

- **A website, not an Android app.** Guests install nothing, and staff can add the page to their home screen.
- **No WhatsApp.** The first demo used it, and it was too much hassle.
- **Guests scan, staff don't.** Each code belongs to one table. The plain address asks the guest to scan.
- **Staff accept every order.** This stops joke orders and orders the kitchen can't make.
- **No staff password.** The kitchen is open and everyone shares one laptop at the counter, so staff have nothing to remember. The owner turns the laptop on once with the owner password. That step stays because the website is public, and without it anyone could open the counter page and accept orders.
- **The owner page is separate** and closes after an hour, because it may be opened on the counter laptop. Sales totals show only there.
- **Four cabins: 11, 12, 13 and 14.** Each seats 4 to 8 people. Other tables are added in the app.
- **Six pictures first, not a long list.** In a trial with a friend, 124 dishes in 22 sections were too hard to look through. Now each of the six opens at most six smaller boxes, and each of those opens a card with every variant and its picture. Any dish takes 4 taps or fewer, without scrolling on a phone.
- **Search forgives spelling.** “Jol momo”, “tupa” and “extreme” find the right dish.
- **Help me choose** asks up to three questions and suggests three dishes, popular ones first. It never suggests alcohol or hukka.
- **Popular** comes from what guests really paid for in the last 30 days. Until there are paid bills it shows the menu’s own best sellers.
- **Taste lines** say how a kind of dish usually tastes, in our own words. They are not reviews.
- **Stars are from our own guests.** After paying, a guest can tap 1 to 5 stars for each dish, with no name. Stars show once a dish has 3 ratings.
- **The logo sets the colours.** Maroon from the sign, red from the scarf, gold from the line around it and cream from behind the chef. The pages are a lighter cream so the food photos and prices are easy to see.
- **Each moving logo has one job.** Steam in the top bar, building itself on the first visit, tossing momos when an order is sent, laughing on the scan page and the thank you, shining on the owner login, spinning while something loads. The opening takes about 3 seconds, shows once a visit, and a tap skips it. It is left out on slow internet and on phones set to show less movement.
- **Steam comes from the food.** Each photo has the food’s position marked, so steam rises from there, strong on soup and none on fried snacks. Cold drops sit only on the glass. Both stop for people who switch off motion.
- **Borrowed photos for now.** They come from Wikimedia Commons and Flickr under licences that allow business use, with credits on their own page. The owner’s own photos replace them.
- **One open call for each cabin.** More taps change nothing until staff press Done, so there are no duplicates.
- **A bill gets its number when the first order is accepted,** so it is the same before and after paying. Rejected orders never join it. If every order was rejected, the next order starts a new bill.
- **Paying closes the cabin.** One button does both, so nobody forgets the second step.
- **A lost connection never loses an order.** The basket stays on the phone until the server shows the order, and sending again can't order twice.
- **The same Google link for everyone.** Asking only happy guests for reviews is unfair and against Google's rules.
- **Switches are checked on the server too,** not only hidden on screen.
- **Membership waits.** It will always be optional.

## Plan and risks

It succeeds if there is no forgotten order and no wrong bill for a full week, and the staff want to keep it.

1. **Set up:** put it online and choose the owner password.
2. **Prepare:** check the menu, add photos of the best sellers and print the cards.
3. **Trial:** use all four cabins for three days, with paper as a backup.
4. **Launch:** fix what the trial shows, then add the other tables.

| Risk | What to do |
| --- | --- |
| The internet or power goes | Paper pad, and a phone with mobile data as a second staff screen |
| The laptop is closed or asleep | Keep it plugged in and open. The owner's phone can show orders too |
| Older guests don’t want to scan | Staff add their order from **Tables** |
| Someone orders as a joke | Nothing is cooked or charged until staff accept it |
| The bill is mistaken for a tax invoice | Every bill says it is an order summary |

### Tax bills

This app is not approved billing software. One Nepali guide, citing the tax office’s own FAQ, says a restaurant that bills by computer [needs its tax office’s approval and listed software](https://bhojanx.com/blog/ird-billing-nepal-guide), even below the turnover limit for compulsory e-billing. Ask the restaurant’s accountant or tax office before using these bills as official ones.

### Guests’ privacy

The app asks guests for no name, phone number or login. Nepal’s Privacy Act [needs a person’s consent before collecting personal data](https://nitipartners.com/case/nepal-data-protection-law/), so membership must ask clearly first.
