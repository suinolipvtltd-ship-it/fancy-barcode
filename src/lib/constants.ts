/**
 * PDF layout constants in points (1 inch = 72 pt).
 * Designed for a 2-up label layout on 4.3-inch wide Zebra label stock.
 */

/** Total page width: 4.3 inches */
export const PAGE_WIDTH = 309.6;

/** Single label width: 2 inches */
export const LABEL_WIDTH = 144;

/** Single label height: 1 inch */
export const LABEL_HEIGHT = 72;

/** Gap between the two label columns: 0.125 inches */
export const COLUMN_GAP = 9;

/** Left margin: 0.0375 inches */
export const LEFT_MARGIN = 2.7;

/** Default label element ordering matching sample PDF: MRP/SKU → Barcode → Barcode Number */
export const DEFAULT_LAYOUT: import("@/lib/types").LabelElement[] = [
  { type: "mrpSku", visible: true },
  { type: "barcode", visible: true },
  { type: "barcodeNumber", visible: true },
  { type: "productName", visible: false },
  { type: "sku", visible: false },
  { type: "mrp", visible: false },
];

/** Name of the httpOnly session cookie used for authentication. */
export const SESSION_COOKIE = "session";

/**
 * Shop details printed on POS invoices. Override any of these with
 * NEXT_PUBLIC_SHOP_* environment variables — they are inlined at build time,
 * so the invoice PDF (rendered in the browser) can read them.
 */
export const SHOP = {
  name: process.env.NEXT_PUBLIC_SHOP_NAME || "Fancy Barcode",
  addressLine: process.env.NEXT_PUBLIC_SHOP_ADDRESS || "",
  phone: process.env.NEXT_PUBLIC_SHOP_PHONE || "",
  gstin: process.env.NEXT_PUBLIC_SHOP_GSTIN || "",
} as const;

/**
 * Seller details printed on the tax invoice.
 *
 * NOTE: these are DUMMY placeholder values — replace them (or set the
 * NEXT_PUBLIC_INVOICE_* environment variables) before printing real bills.
 */
export const INVOICE_COMPANY = {
  name:
    process.env.NEXT_PUBLIC_INVOICE_COMPANY || "Fancy Fawn Kids Wear",
  gstin: process.env.NEXT_PUBLIC_INVOICE_GSTIN || "29ABCDE1234F1Z5",
  pan: process.env.NEXT_PUBLIC_INVOICE_PAN || "ABCDE1234F",
  addressLines: [
    "123, 4th Cross, Indiranagar",
    "Above Sample Pharmacy, 1st Floor",
    "Bengaluru Urban, KARNATAKA, 560038",
  ],
  mobile:
    process.env.NEXT_PUBLIC_INVOICE_MOBILE || "+91 98765 43210, 90000 00000",
  email: process.env.NEXT_PUBLIC_INVOICE_EMAIL || "hello@fancyfawn.example",
  /** GST state code printed under "Place of Supply". */
  stateCode: "29",
  stateName: "KARNATAKA",
} as const;

/**
 * Bank / UPI details printed at the bottom of the invoice.
 * NOTE: DUMMY placeholder values.
 */
export const INVOICE_BANK = {
  bank: process.env.NEXT_PUBLIC_INVOICE_BANK || "HDFC Bank",
  accountHolder:
    process.env.NEXT_PUBLIC_INVOICE_ACCOUNT_HOLDER || "FANCY FAWN KIDS WEAR",
  accountNumber:
    process.env.NEXT_PUBLIC_INVOICE_ACCOUNT_NUMBER || "50200000000000",
  ifsc: process.env.NEXT_PUBLIC_INVOICE_IFSC || "HDFC0001234",
  branch: process.env.NEXT_PUBLIC_INVOICE_BRANCH || "INDIRANAGAR BRANCH",
  upiId: process.env.NEXT_PUBLIC_INVOICE_UPI || "fancyfawn@hdfcbank",
} as const;

/** Exchange & return policy printed in the invoice footer. */
export const INVOICE_POLICY =
  "Party frocks and gowns are strictly non-returnable and non-exchangeable. " +
  "Ethnic wear and footwear are eligible for exchange only within 7 days of " +
  "purchase, provided items are unused with original tags intact.";
