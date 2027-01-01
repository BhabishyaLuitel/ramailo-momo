# Roadmap

## Done

- Guests order from the code on their table. Staff accept, or reject with a reason.
- Call waiter, with a reason and On my way / Done
- Bill with a number, rates, discount, optional PAN, VAT number and tax, and a print or PDF layout
- Feedback with stars and a comment, and one Google review link for everyone
- Owner switches for Call waiter, Bill and Feedback

## Later

Not started. Talk to the restaurant before building any of these.

| Idea | What is already there to build on |
| --- | --- |
| Kitchen screen with live orders, priority tags and cooking timers | Every order keeps the time it was made, accepted and served, and the staff page already updates live. Needs a kitchen login and a priority on each order. |
| Sales reports and best-selling items | The **Sales** page has a first version: by day, best sellers, busy hours and a download. Add months, discounts given and profit. |
| Bill splitting and tips | `bill()` in `src/restaurant.js` is the one place a bill is added up. Splitting needs a table of payments for each bill. |
| Online payment | Needs a merchant account (eSewa, Khalti or Fonepay) and its fees. The server must check each payment itself. |
| Wi-Fi details, membership, discounts, rewards and games | Wi-Fi is one more setting. Membership collects personal data, so it must be optional and ask clearly first. |
| More than one restaurant | Each restaurant gets its own Durable Object and data. Needs a way to choose the restaurant from the web address in `src/index.js`. |
| Selling parts as paid add-ons | The switches belong to the owner today. To sell them, move them to a login the owner doesn't have. |

Also waiting: moving a bill to another table, alerts while the page is closed, and official tax bills.
