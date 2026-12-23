# Inventory Management - Next.js + Prisma

A complete inventory system: login with admin and employee roles, stock
inventory, requisitions, returns, user management, printable reports and a
data-only SQL backup. The app talks to the **MySQL database**
`inventory_system` and reads/writes its five tables.

```bash
npm install          # installs packages and generates the Prisma client
npm run dev          # http://localhost:3005
npm run build        # production build
npm start            # production server on port 3005
```

`.env` holds the connection:

```
DATABASE_URL="mysql://root@127.0.0.1:3306/inventory_system"
AUTH_SECRET="change-me-to-a-long-random-string"
NEXT_TELEMETRY_DISABLED="1"
```

`prisma/schema.prisma` maps the existing tables. It does not create or change
them - the database is the one already in use.

## How it is put together

| Part | Where |
| --- | --- |
| API routes | `src/app/api/**/route.ts` |
| Business rules (stock, status, returns) | `src/lib/requisitions.ts` |
| Auth (signed cookie session) | `src/lib/auth.ts` |
| Request/response helpers | `src/lib/api.ts` |
| Date and row shaping | `src/lib/shape.ts` |
| Dashboard shell assembly | `src/lib/dashboard.ts` + `public/dashboard/*.html` |
| Screens (login, dashboard) | `src/app/page.tsx`, `src/app/dashboard/page.tsx` |
| Dashboard behaviour (in the browser) | `src/lib/browser/**` |
| Page CSS | `src/app/globals.css` |

The dashboard HTML keeps its original markup and ids. `src/lib/dashboard.ts`
stitches the pieces together and drops the admin-only blocks (marked
`@admin:start` / `@admin:end`) for an employee login. The dashboard behaviour
lives in `src/lib/browser`, written in TypeScript: the modules register their
functions on `window.InventoryApp` and are started by `src/lib/browser/app.ts`.

## Features

- Login/logout, admin vs employee roles, bcrypt-hashed passwords
- Inventory: list, search, sort, paginate, add (qty 0 = out of stock), edit,
  delete, rename propagation into requisitions and returns, CSV export
- Inventory report grouped by category, with per-item quantities
- Requisitions: submit with item picker, history, approve/reject (deducts
  inventory), item consumable toggle, note editing, status recomputation,
  clear by type, CSV export
- Returns: process returns (validation, stock restoration, requestor snapshot),
  history, clear, CSV export
- Users: list, create, edit (blank password keeps the old one), delete
  (own account protected)
- Requisition report page (print / save as PDF)
- Data-only SQL backup download
- Dark mode from the browser's colour scheme, mobile cards and menu

## Notes

- `inventory_system.sql` at the repository root is the database dump for
  reference / a fresh setup.
- `AUTH_SECRET` signs the session cookie. Set your own value in production.
