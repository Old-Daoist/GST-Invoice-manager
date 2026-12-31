# GST Invoice Manager

A simple invoicing app for one shop owner. Create GST invoices, track payments, and view the balance due.

**Live app:** https://gst-invoice-manager-olive.vercel.app/

## Tech stack

Versions below are the versions currently locked in `package-lock.json`.

- **Runtime:** Node.js 24.x; npm 11 or newer
- **Frontend:** React 19.3.1, TypeScript 7.1.2, Vite 8.4.6, Tailwind CSS 4.3.5
- **API:** Express 5.3.0, Prisma 6.19.3, Zod 4.6.7
- **Tests:** Vitest 5.1.2, Supertest 7.1.5
- **Database:** SQLite for local development; Neon PostgreSQL in production
- **Hosting:** Vercel frontend and Render API

## Features

- Create, search, sort, and view invoices.
- Calculate GST on the server: CGST/SGST for Maharashtra, IGST for other states.
- Record full or partial payments and see the updated status and balance.
- Print, download, or share invoice PDFs.
- Use the built-in calculator for basic arithmetic and percentages. For example, `200 + 10% = 220`.

## Run locally

You need Node.js 24.x and npm 11 or newer.

Clone the repository and enter its folder:

```powershell
git clone https://github.com/Old-Daoist/GST-Invoice-manager.git
cd GST-Invoice-manager
```

Set up the local database and start the app:

```powershell
Copy-Item .env.example apps/api/.env
npm ci
npm run db:generate
npm run db:migrate
npm run dev
```

Open the Vite URL shown in the terminal. The API runs on port `3000`. Local development uses SQLite, so Neon and Render are not required to run the app locally.

## Check the work

```powershell
npm test
npm run build
```

The tests include the assignment's two-item GST example. Expected totals:

| Customer state | CGST | SGST | IGST | Invoice total |
| --- | ---: | ---: | ---: | ---: |
| Maharashtra | ₹77.87 | ₹77.87 | — | ₹1,324.24 |
| Karnataka | — | — | ₹155.73 | ₹1,324.23 |

Taxes are rounded per item to two decimal places using half-up rounding. Payments of zero, negative amounts, or more than the remaining balance are rejected.

## Deployment

- **Database:** Neon PostgreSQL.
- **API:** Render Blueprint from `render.yaml`. Set `DATABASE_URL` to Neon’s pooled connection string and `DATABASE_URL_UNPOOLED` to its direct connection string.
- **Frontend:** Vercel, using the repository root. Set `VITE_API_BASE_URL` to the Render API URL and set Render's `ALLOWED_ORIGINS` to the Vercel production origin (HTTPS, no trailing slash).

## Scope and limitations

The assignment's invoice, GST, list, detail, and payment requirements are implemented. Login is intentionally omitted because the assignment specifies one shop owner. The GST rules are simplified to the assignment; this is not a complete GST filing system. Local SQLite invoices are not automatically copied to Neon.

The API has no authentication. Anyone who can reach it can read or change invoice data. Only use the public deployment if that is acceptable; do not store sensitive customer records without adding authentication.
