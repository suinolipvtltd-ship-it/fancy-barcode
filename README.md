This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Inventory + Chrome extension

Beyond label generation, the app now stores products/stock and accepts sales from
a companion Chrome extension (`extension/`). The extension detects sales on
Swipe, books a Google Calendar reminder for the same customer one year later,
and looks up live stock by scanning a product QR code.

Setup, in order:

```bash
psql "$DATABASE_URL" -f scripts/migrate.sql        # products, sales, api_tokens, …
npm run import-products -- sample-products.csv     # bulk-load SKUs + stock
npm run issue-token -- you@example.com "Chrome extension"
```

Then follow [`extension/README.md`](extension/README.md) (Google OAuth client,
loading the unpacked extension, settings).

New endpoints: `GET|POST /api/inventory`, `POST /api/inventory/scan`,
`POST /api/sales`, `POST /api/calendar/events`, `GET|POST|DELETE /api/tokens`.
Product QR codes point at `/p/<sku>`, a public read-only stock page.

## Point of Sale

`/pos` is a browser till: scan a barcode (or search by barcode, SKU, style code
or name), add products to a bill, apply a discount, pick cash/UPI/card, then
save the bill and hand the customer a PDF.

- **Scan & check availability** opens the camera, looks up the exact
  barcode/SKU and shows the live stock count without billing.
- **Bill & save** records the sale through `POST /api/sales`
  (`source: "pos"`, idempotent bill number), decrements stock and creates the
  usual birthday reminder.
- The invoice PDF is rendered in the browser (`@react-pdf/renderer`), so it can
  be downloaded, shared through the device share sheet, or summarised on
  WhatsApp. Shop name/address/phone/GSTIN come from `NEXT_PUBLIC_SHOP_*`.
- Products are looked up through `GET /api/products?code=…` / `?q=…`.

Product sheets are imported with `npm run import-products -- products.csv`.
The variant SKU (`Sku Id`) is used as the barcode, so every size scans
separately; `Product Code` is kept as the parent style and `GST %` is stored on
the product. A product's variants are every row that shares the same `Product
Code`; `Size` and `Colour` tell them apart. Run `scripts/migrate.sql` first —
the POS adds `products.barcode`, `products.product_code`, `products.color`,
`products.gst_rate` and the bill breakdown columns on `sales`.

## Product manager

`/products` is the catalogue admin: search by name/SKU/barcode/style, add a
product, edit any field, or delete one (past bills keep their SKU text). The
header shows total products, units in stock and how many are low.

- **Bulk upload** accepts `.csv` or `.xlsx` with the same columns as the sample
  sheet (`Sku Id`, `Name`, `Barcode`, `Product Code`, `Size`, `Colour`,
  `Selling Price`, `GST %`, `Quantity`). Rows that share a `Product Code` are
  variants of the same product. Rows are validated in the browser, previewed,
  then sent to `POST /api/products/bulk`, which upserts the whole batch in one
  transaction. Duplicate SKUs in a file keep the last row.
- **Download CSV** hits `GET /api/products/export`; the column names match the
  importer, so the downloaded file can be edited and uploaded again.
- CRUD endpoints: `POST /api/products`, `PATCH|DELETE /api/products/[sku]`.



## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
