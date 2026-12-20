# Inventory Management - Next.js + Prisma

A 1:1 conversion of the PHP MVC system in this same repository (`app/`, `public/`,
`config/`, `inventory_system.sql`). The Next.js app talks to the **same MySQL
database** (`inventory_system`) and reads/writes the same five tables, so both
systems can run side by side on the same data.

```bash
npm install          # installs packages and generates the Prisma client
npm run dev          # http://localhost:3005
npm run build        # production build
npm start            # production server on port 3005
```

`.env` holds the connection, matching `config/database.php`:

```
DATABASE_URL="mysql://root@127.0.0.1:3306/inventory_system"
AUTH_SECRET="change-me-to-a-long-random-string"
```

## What maps to what

| PHP | Next.js |
| --- | --- |
| `app/core/Router.php` (routes) | `src/app/api/**/route.ts` |
| `app/controllers/*.php` | the `route.ts` handler of the same name |
| `app/models/*.php` | Prisma calls + `src/lib/requisitions.ts` |
| `app/helpers/Session.php` | signed cookie in `src/lib/auth.ts` |
| `app/views/dashboard/*.php` | `src/lib/dashboard.ts` + `public/dashboard/*.html` |
| `public/assets/js/**` | copied unchanged to `inventory-next/public/assets/js` |

The dashboard HTML keeps the original markup and ids. `src/lib/dashboard.ts`
stitches the pieces together and drops the admin-only blocks (marked
`@admin:start` / `@admin:end`) for an employee login, which is what
`<?php if ($isAdmin): ?>` did. The untouched PHP JavaScript then runs exactly
as before.

## Features kept

- Login/logout, admin vs employee roles, `password_hash` logins verified with bcrypt
- Inventory: list, search, sort, paginate, add (qty 0 = out of stock), edit,
  delete, rename propagation into requisitions and returns, CSV export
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
