# Ledger — Billing & CRM

A small invoice and customer app in plain HTML, CSS and JavaScript. Data lives in your Supabase project, protected by Supabase Auth and row level security.

## Setup

1. **Create the tables.** In your Supabase project open the SQL editor, paste the contents of `schema.sql`, and run it once on a fresh project. If your database was created from an earlier version, run `products.sql` to add the product catalog, then `demo-readonly.sql` to add the demo account's read-only rule.
2. **Fill in `config.js`.**
   - `SUPABASE_URL` and `SUPABASE_ANON_KEY`: Project Settings → API. Use the **anon / public** key, never `service_role`.
   - `CURRENCY`: symbol, decimals and locale used to format money.
   - `BUSINESS`: name, email, phone, address printed on every invoice.
3. **Create your user.** In Supabase open Authentication → Users → Add user, enter an email and password, and keep "Auto confirm" on. The app only has a sign-in screen, so accounts are made here, not in the app.
4. **Open `index.html`** in a browser and sign in. Start by adding products, then invoices.

If a user is added without confirming their email, they must confirm it before signing in.

## Demo data

To show the app with realistic data, create the demo user in Supabase (Authentication → Users → Add user, `demo@gmail.com` / `demo123`, Auto confirm on), then run `demo-data.sql` once in the SQL editor. Put the email you sign in with in `target_email` at the top, or leave it empty to use the newest account. It adds 10 products, 10 customers and 11 invoices dated over the last five months, so the dashboard and statistics look filled in. Running it twice adds nothing.

The sign-in screen shows the credentials set in `CONFIG.DEMO` in `config.js`.

Signed in as that account the app is read-only. Every write control stays visible but is disabled with a lock sign — add, edit and delete on customers, products and invoices, and changing invoice status — and the invoice edit page can't be opened. The lock is also enforced in the database: `demo-readonly.sql` (already part of `schema.sql`) adds a trigger that rejects any insert, update or delete made with the demo user's session, including direct API calls.

Run `demo-readonly.sql` once if your database predates it; it is safe to re-run.

## What's inside

| File | Role |
| --- | --- |
| `index.html` | App shell, sign-in screen, customer and product dialogs |
| `styles.css` | Layout, components, print stylesheet |
| `config.js` | Supabase keys, currency, business details |
| `logic.js` | Pure helpers: money, totals, overdue, invoice numbering, escaping |
| `db.js` | Supabase client and all queries |
| `app.js` | Auth gate, hash router, views, event wiring |
| `schema.sql` | Tables, totals view, indexes, RLS policies |
| `products.sql` | Adds the product catalog to a database made from an earlier `schema.sql` |
| `demo-data.sql` | Optional: 10 products, 10 customers and 11 invoices for demos |
| `demo-readonly.sql` | Makes the demo account read-only at the database level |
| `selftest.html` | Open in a browser to check `logic.js` |

## Using it

- **Customers** — add and edit with a name and phone, search, delete. A customer with invoices can't be deleted, so billing history survives.
- **Products** — the catalog of things you bill for: a name and a price. Invoice lines are picked from this list, so the price is filled in for you.
- **Invoices** — a new invoice asks for a customer name and phone; typing a phone number already in the CRM fills in that customer's name. An existing name or phone is reused, a new name is added to the CRM. New invoices start as drafts. Editing an invoice keeps the customer and status dropdowns. Add product lines, set the issue date, save. There is no due date. Numbers are `INV-YYYY-NNN` per year.
- **Status** — `draft`, `sent`, `paid`. Invoices created before due dates were dropped still show their old due date and can turn `overdue`.
- **Print / PDF** — open an invoice and use "Print / PDF"; the browser's print dialog can save it as a PDF. Only the invoice sheet is printed.
- **Statistics** — total sales with a six-month chart, most sold products, most sold products today, and top customers by revenue.
- **Dashboard** — paid total, outstanding, overdue amount and count, customer count, recent invoices.

## Notes and limits

- Single user per account. RLS ties every row to the signed-in user; nobody can read another account's data with the anon key.
- Money is stored as integer cents. Invoice totals are computed by the `invoice_totals` view, not duplicated in a column.
- Invoice numbers are generated in the browser from the highest existing number. Two tabs saving at the same instant can collide; the database rejects the duplicate rather than creating it.
- Not included in this version: tax, partial payments, recurring invoices, emailing invoices, and editing business details in the UI (use `config.js`).
- Opening `index.html` directly from disk works because the app uses classic scripts, not ES modules. Anything that needs the network (fonts, Supabase) still needs an internet connection.
