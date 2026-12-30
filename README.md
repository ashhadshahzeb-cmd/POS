# Pioneer Broast POS

Point of sale, kitchen display, online ordering, stock, expenses and a daily dashboard for Pioneer Broast.
Built with Next.js, TypeScript, Tailwind CSS, Prisma and PostgreSQL.

## Current state

Tested on this computer with PostgreSQL 18, using sample data only.

| Checked | Not checked yet |
|---|---|
| Type check, lint, 60 unit tests, production build | Printing on a real thermal printer |
| 21 workflow tests on PostgreSQL: orders, split payments, refunds, stock, expenses, and several people acting at once | A production server with HTTPS |
| The running app over HTTP: every page, role limits, live updates | A full day of real use by staff |
| Backup and restore: all 40 tables came back identical | Hosted databases such as Supabase or Neon |

`.env` is not in the repository. Copy `.env.example` to `.env` to start.

## Install

Needs Node.js 22.12 or newer.

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

Open http://localhost:3000 for staff and http://localhost:3000/order for customers.

> This folder is inside OneDrive. Syncing `node_modules` and `.next` is slow and can lock files. Moving the project to a folder such as `C:\Projects` is recommended.

## Connect a database

**Option A, on this computer.** Keep this running in its own window. It is a real PostgreSQL server and stores its data in `.pioneer-broast` in your user folder.

```powershell
npm run db:start
```

While it is running, the sample database works too. For a clean start, set `DATABASE_URL="postgresql://pioneer:pioneer@localhost:54329/pioneer"` in `.env`. That password is for local use only.

**Option B, your own server or a hosted one** (Supabase, Neon, RDS). Put its connection string in `DATABASE_URL`. Use a direct or session-mode connection: live updates use PostgreSQL `LISTEN`, which transaction-mode poolers do not support.

Then create the tables, the setup data and the first account:

```powershell
npm run db:migrate
```
```powershell
npm run db:seed
```
```powershell
npm run admin:create
```

- `db:seed` adds roles, payment methods, the menu, ten tables and expense categories. It never creates sales or staff, and running it again never resets prices you changed.
- `admin:create` prints a temporary password once. Forgotten it? Run `npm run admin:create -- --reset`.

### Test it

Set `TEST_DATABASE_URL` in `.env`. The database name must end in `_test`, because **everything in it is erased on every run**.

```powershell
npm run test:integration
```

### Sample data (development only)

`npm run db:demo` adds sample staff (`demo-owner`, `demo-manager`, `demo-cashier`, `demo-kitchen`, password `DEMO_PASSWORD` from `.env`), ingredients and recipes. Add `-- --orders` for a few orders too. It refuses to run in production or against a database on another computer.

## First-day setup

1. **Settings**: address, phone, logo, opening hours, tax, receipt size.
2. **Menu**: check prices, add photos. "Cold Drink" and "M.W." were given two prices each and are set up as Small and Large; rename them if that is wrong.
3. **Inventory**, then **Menu** recipes. Profit is only accurate once items have a recipe or a cost, and the app says when they do not.

## Roles

| Role | Can do |
|---|---|
| Super Admin | Everything |
| Manager | Everything except settings and the activity log |
| Cashier | Orders, payments, small discounts, customer receipts |
| Kitchen Staff | Kitchen display |

There is no screen for staff accounts. `npm run admin:create` makes a Super Admin, or resets one with `-- --reset`; other accounts and role changes have to be made in the database. Everyone can change their own password from the menu.

When a cashier needs to cancel, refund or give a larger discount, a manager can approve that one action on the cashier's screen with their own password. Admin receipts are off for cashiers by default.

## Serving a table

1. **POS > Dine-in**, choose the table, add items, **Save to table**. Nothing is paid yet.
2. The guests want more: **Tables**, tap that table, add the items, **Send to kitchen**. The kitchen sees only the new items as outstanding.
3. They change their mind: press the bin beside the item, on the table or on the bill, and choose how many. The bill drops at once and the reason is kept in the activity log. A cashier needs a manager's approval once the kitchen has started it.
4. They ask for the bill: tap the table, **Bill and place order**. It lists everything from every round. Take the payment (**Split payment** divides it, for example part cash and the rest by bank), and the slip prints and the table is free. **Print bill only** gives them the slip first and keeps the table open.

## How it works

- **Sales** count on the trading day an order is completed. The day starts at 5 am, so 1 am sales belong to the evening before.
- **Profit** = sales, less tax and refunds, less food cost, wastage and expenses. Ingredients you buy are not an expense, because the food cost already covers them.
- **Stock** is taken once per order, when it is completed by default. This can be changed to placed or accepted.
- **Buying ingredients**: Inventory > Adjust > Add to stock. Enter what you paid per unit and the average cost is updated.
- **Payments** by card, bank, Easypaisa and JazzCash are recorded, not charged. Confirm them on your card machine or phone. Customers ordering online pay at the counter.
- **Live updates** use server-sent events from PostgreSQL notifications, with regular refreshing as a fallback.
- **Table QR codes**: Settings > Tables has an order link for each table. Turn it into a QR code with any generator.

## Removed features

Reports, staff management, delivery, shifts and purchases were removed on 30 December 2026. Their database tables and past records are still there but nothing uses them, so old delivery orders can still be opened and completed.

## Receipt printing

Every print button shows the slip on screen first, with **Print slip** under it. After a table's bill the print window also opens by itself.

Install the printer in Windows with its own driver, choose the paper size in Settings, and in the print window choose that printer, margins **None** and scale **100%**. To print without the window, start Chrome with `--kiosk-printing`; it then uses the default printer. The cash drawer opens through the printer driver's own setting.

## Production

1. Use a PostgreSQL server with daily backups. In `.env` set `DATABASE_URL`, `COOKIE_SECURE=true` and, only behind your own proxy, `TRUST_PROXY=true`.
2. Install, migrate, seed, build and start:

```powershell
npm ci
```
```powershell
npm run db:migrate
```
```powershell
npm run db:seed
```
```powershell
npm run build
```
```powershell
npm start
```

3. Keep it running with a service manager (systemd, PM2 or a Windows service), and put HTTPS in front (Caddy, nginx or your host). The proxy must set `X-Forwarded-For` and `X-Forwarded-Host`, and allow responses that stay open for five minutes on `/api/events`.
4. Check it from outside: `npm run test:http -- https://your-address`

Run one app process. The sign-in and online-order limits are counted per process. `/api/health` answers 503 when the database is unreachable, for uptime monitoring.

**Updating:** back up, get the new version, then `npm ci`, `npm run db:migrate`, `npm run db:seed`, `npm run build`, and restart.

## Deploying on Vercel

1. Create a PostgreSQL database that Vercel can reach (for example Neon, from the project's Storage tab). The one on your own computer cannot be used.
2. Project settings > Environment Variables: `DATABASE_URL`, `DATABASE_URL_UNPOOLED` (the direct address, needed for live updates and migrations), `COOKIE_SECURE=true` and `TRUST_PROXY=true`.
3. From this computer, with those two addresses in `.env`: `npm run db:migrate`, `npm run db:seed`, `npm run admin:create`. Then redeploy.

Forgotten password: `npm run admin:password -- admin <settings file>` asks for a new one, where the file is the one saved by `vercel env pull <settings file> --environment production`. Delete that file afterwards.

Vercel's free Hobby plan is for non-commercial use, and screens left open all day use its limits quickly.

## Backup and recovery

```powershell
npm run db:backup
```

Writes every table to a dated folder in `BACKUP_DIR` while the restaurant keeps working, and removes backups older than `BACKUP_KEEP_DAYS`. Schedule it daily with Task Scheduler or cron, and copy the folder to another place: a backup on the same disk does not survive that disk. Backups contain customer details and password hashes, so keep them private.

To restore into a new database, run `npm run db:migrate` on it, then:

```powershell
npm run db:restore -- backups/pioneer-2026-01-31T10-00-00Z
```

It all succeeds or nothing changes. Restoring over existing orders needs `--replace` and erases what is there. Practise a restore before you need one.

## Commands

| Command | Does |
|---|---|
| `npm run dev` | Start for development |
| `npm run build`, `npm start` | Build and run for production |
| `npm test` | All tests; those needing a database are skipped without `TEST_DATABASE_URL` |
| `npm run lint`, `npm run typecheck` | Code checks |
| `npm run test:http` | Check a running app from outside |

## Where things are

`src/app` screens and API routes · `src/server` business rules and database access · `src/lib` shared calculations and permissions · `prisma` schema, migration and seed · `scripts` admin, backup and local database · `tests`
