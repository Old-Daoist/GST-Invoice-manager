# GST Invoice Manager

A lightweight shop invoicing app built with React, TypeScript, Vite, Tailwind CSS, Express, SQLite, Prisma, and Zod.

## Requirements

- Node.js 24 or newer
- npm 11 or newer

## Setup

From the project root:

```powershell
Copy-Item .env.example apps/api/.env
npm install
npm run db:generate
npm run db:migrate
npm run dev
```

The web app is available at the Vite URL printed in the terminal. The API runs on port `3000`; Vite proxies `/api` requests to it. Set `PORT` and `DATABASE_URL` in `apps/api/.env` to override the defaults.

## Single shared shop

This deployment uses one shop and one shared invoice list for the owner's devices. There are no accounts, access codes, or live-push syncing. Devices read and write the same API database; changes appear when the invoice list is fetched or when the browser returns to the app.

The API is intentionally unauthenticated as requested. Anyone who can reach the deployed site/API can view, create, or change the shop's invoices. Only deploy it for a trusted/private audience, or add authentication before using it with sensitive customer records. CORS only controls browser origins; it does not prevent direct API access.

## Features

- One shared shop and invoice list available to the owner's devices through the central API database.
- Shop setup for name, address, and city/district; the state is fixed to Maharashtra.
- Create invoices with an Indian state/UT customer selector, multiple line items with unit, kg, weight, volume, box, and dozen measurements, and GST rates of 0%, 5%, 18%, or 40%.
- Search invoices by number or customer, sort by date or total, view invoice lines, and record partial or full payments.
- View customer-ready invoices with itemized GST, CGST/SGST or IGST totals, print them, download PDF copies, or share them where the browser supports sharing.
- Backend-generated sequential numbers in the `INV-000001` format.
- A small built-in four-operation calculator.

Shop details are copied onto each invoice when it is created, so later profile edits do not change existing invoices.

## Financial rules

Money is calculated on the server using integer paise and `BigInt`; decimal amounts cross the HTTP boundary as strings. Quantity is represented in thousandths. Each taxable line value is rounded to two decimal places using half-up rounding before GST. CGST and SGST (Maharashtra) or IGST (other states/UTs) are each rounded independently per line. The invoice total is the sum of those rounded line values and taxes.

This implements the agreed assignment rules; it is not intended to cover every GST filing or place-of-supply scenario.

## Tests and build

```powershell
npm test
npm run build
```

The API tests use a separate SQLite `test.db`, reset before the test run. Tests cover GST rounding, state normalization, validation, invoice numbering, payments, search, and sorting.

## Deploying to Render and Vercel

The repository includes a Render Blueprint (`render.yaml`) for the Express API and a Vercel configuration (`vercel.json`) for the Vite frontend.

1. Push the repository to GitHub and create a Render Blueprint from it. The API uses a paid single-instance service because Render persistent disks are required for SQLite; the disk is mounted at `/var/data`, and production migrations run at service startup after the disk is mounted.
2. After Render creates the API, copy its public service URL (for example, `https://gst-invoice-api.onrender.com`).
3. Import the same repository into Vercel with the repository root as the project root. Add `VITE_API_BASE_URL` as a production environment variable with the Render API URL, then deploy.
4. Copy the Vercel production domain and replace `ALLOWED_ORIGINS` in the Render service environment with that exact HTTPS origin (no trailing slash). Redeploy the API. Add additional exact origins only if you intend to use Vercel preview deployments.

The Render service keeps a single API instance because SQLite on a persistent disk is not a multi-instance database. Render disk-backed deploys briefly stop the existing instance before starting the new one. The Blueprint starts with `http://localhost:5173` in `ALLOWED_ORIGINS`; replace it with the Vercel domain before using the public site. CORS is not an access-control mechanism; the deployed API is open by design.

The first production deployment starts with an empty database; existing local invoices remain in the local database. Moving local records to Render would require a separate secure data-transfer step. Actual deployment also requires connecting the repository and setting the provider environment values in your Render and Vercel accounts.
