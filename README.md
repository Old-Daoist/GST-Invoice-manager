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

The repository includes a Render Blueprint (`render.yaml`) for the Express API and a Vercel configuration (`vercel.json`) for the Vite frontend. The API uses PostgreSQL in production and SQLite only for local development and tests.

1. Create a Neon PostgreSQL project. The Singapore region is a good choice for this app. From Neon’s connection details, copy both the pooled connection string and the direct connection string.
2. In Render, create a Blueprint from this GitHub repository. When prompted for environment values, set `DATABASE_URL` to Neon’s pooled connection string and `DATABASE_URL_UNPOOLED` to its direct connection string. These are secrets: enter them in Render and do not commit them to the repository. The API uses `DATABASE_URL`; production migrations use `DATABASE_URL_UNPOOLED`.
3. After the Render API is live, copy its public URL (for example, `https://gst-invoice-api.onrender.com`). Import the same repository into Vercel using the repository root, set `VITE_API_BASE_URL` to that Render URL, and deploy.
4. Copy the Vercel production origin (for example, `https://your-site.vercel.app`) into the Render service’s `ALLOWED_ORIGINS` environment variable. Use the exact HTTPS origin with no trailing slash, then redeploy the API. Add preview origins only if you intend to use them.

The free Render API spins down after 15 minutes without traffic and can take about a minute to start again. Neon’s free plan also has usage limits and suspends inactive compute, so the first request after inactivity may be slow. The Blueprint starts with `http://localhost:5173` in `ALLOWED_ORIGINS`; replace it with the Vercel origin before using the public site.

There is deliberately no login or access code. Anyone who can reach the API can view and change the shop’s shared invoice data; CORS is not authentication. Use this deployment only if that public access is acceptable.

A newly provisioned production database starts empty; existing Neon records are preserved. Existing invoices in the local SQLite database are not transferred automatically and remain on the development machine. Deployment still requires connecting the GitHub repository in your Render and Vercel accounts.
