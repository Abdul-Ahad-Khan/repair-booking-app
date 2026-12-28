# Repair booking app

A bike workshop's booking site. Customers pick a job and a time, the workshop sees the booking appear on its board, and both sides follow the repair live. Two people can never get the same bench at the same time.

**This is a sample project.** The shop, the staff, the customers and the prices are made up. It isn't client work.

![A customer books on the left and the workshop board updates on the right](docs/pictures/live-demo.gif)

## What it does

**For customers, with no account**
- Pick a job, a day and a free time. A time that someone else takes disappears from the screen while you're looking at it.
- Get a ticket with a code. The page moves along by itself: booked, on the workbench, ready to collect.
- Cancel online up to the start time.

**For the workshop, after signing in**
- See the day by mechanic, with a line for the time now.
- Start a job, mark it ready, move it, cancel it, add notes, or add a booking for someone at the counter.
- The owner can also change prices and hide a job. Bikes already booked keep the old price.

| Booking | Staff board |
| --- | --- |
| ![Booking page](docs/pictures/booking.png) | ![Staff board](docs/pictures/staff-board.png) |

## Run it

You need Docker. Then:

```
docker compose up --build
```

Open http://localhost:8080. The board has a busy day on it already. If the shop is closed today, it opens on the next open day.

| Sign in as | Email | Password |
| --- | --- | --- |
| Owner | owner@example.com | demo-workshop |
| Mechanic | mechanic@example.com | demo-workshop |

To see the live part, open the site in two windows: book in one and watch the staff board in the other.

## How two people are kept out of the same slot

Checking that a time is free and then saving it isn't enough, because two people can both check before either one saves.

So every booking also writes one row for each half hour it uses, and that table's key is **bench + date + time**. The database refuses a second row with the same key. When that happens the app looks for another free bench, and if there isn't one, it tells the customer that the time was just taken. The rule sits in the database, so it holds however many copies of the app are running.

One of the tests sends 40 bookings for the same time at once. There are three benches, so exactly three get in.

The code is in [`BookingDesk.cs`](api/Bookings/BookingDesk.cs), in the method `Save`.

## What it's made with

| Part | Used for |
| --- | --- |
| React 18, TypeScript, Vite, MUI | The website |
| ASP.NET Core Web API (.NET 10) | The rules and the data |
| EF Core and PostgreSQL | Storage |
| SignalR | Live updates |
| Redis | Cached prices and free times, and live updates across several copies of the app |
| JWT | Staff sign-in, with an owner and a mechanic role |
| Docker | One command to start everything |

A few choices worth knowing:

- **Customers hear only that something changed.** Names and phone numbers go to signed-in staff. The public ticket shows neither.
- **The cache can't sell a taken slot.** It only feeds the screen. The database decides when you book.
- **Redis can be down.** Bookings still work, and the app reads from the database.
- **Two staff can't overwrite each other.** The second one gets the latest version instead.
- **All times are on the shop's own clock,** wherever the server or the visitor is.

## Tests

There are 35. The first line starts a database and Redis for them.

```
docker compose -p repair-dev -f compose.dev.yaml up --wait -d
dotnet test                         # 23 tests of the API, on a real database
cd web
npm ci
npm test                            # 8 tests of the website
```

Four more run in real browsers, against the whole app. They book in one browser and watch another, and check every screen's accessibility and fit on a phone.

```
docker compose up --build --wait -d
cd web
npx playwright install chromium
npm run e2e
```

## Working on it

You need the .NET 10 SDK and Node 22. Start the database and Redis as above, then run these in two windows and open http://localhost:5173:

```
dotnet run --project api
```

```
cd web
npm run dev
```

## Before using it for a real shop

- Set `Jwt__Key` to a random text of at least 32 characters, set your own database password, and leave `DemoData` off.
- Put it behind HTTPS. Behind a proxy, also set `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true`, so the limits on sign-in attempts count per visitor.
- Still to build: screens for adding staff, services and holidays, text or email reminders, and online payment.

## Where things are

```
api/Bookings   booking rules, and what the API sends and receives
api/Live       live updates
api/Data       database, cache and demo data
api/Domain     shop hours, statuses and tables
web/src/pages  one file per screen
web/e2e        browser tests
tests          API tests
```
