import * as XLSX from "xlsx";
import { parseProductInput, type ProductInput } from "@/lib/productValidation";

/**
 * Spreadsheet import/export for the product manager.
 *
 * The column aliases mirror `scripts/import-products.mjs`, so the same sheet
 * that seeds the shop from the command line can be dropped into the browser.
 * `Sku Id` (the variant) is preferred over `Product Code` (the parent style).
 */

export interface ProductSheetResult {
  products: ProductInput[];
  /** Rows that could not be imported, with their spreadsheet row number. */
  errors: string[];
  /** Non-fatal notes, e.g. duplicate SKUs. */
  warnings: string[];
  /** Data rows seen in the sheet (excluding the header). */
  totalRows: number;
}

const SKU_ALIASES = [
  "sku id",
  "skuid",
  "sku",
  "sku code",
  "barcode",
  "product code",
  "item code",
  "code",
];
const NAME_ALIASES = ["product", "product name", "name", "item name", "item", "title"];
const BARCODE_ALIASES = ["barcode", "barcode value", "barcode no", "ean", "upc", "gtin"];
const PRODUCT_CODE_ALIASES = ["product code", "productcode", "style code", "style"];
const SIZE_ALIASES = ["size"];
const COLOR_ALIASES = ["colour", "color", "col"];
const PRICE_ALIASES = ["selling price", "unit price", "mrp", "price", "rate", "amount"];
const GST_ALIASES = ["gst %", "gst", "gst rate", "tax", "tax %"];
const STOCK_ALIASES = [
  "quantity",
  "qty",
  "stock",
  "stock qty",
  "opening qty",
  "opening stock",
  "units",
];
const THRESHOLD_ALIASES = ["low stock threshold", "low stock", "threshold"];

function normalizeHeader(key: string): string {
  return key.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * First non-empty value whose header matches `aliases`, in alias order (not
 * column order), so "Sku Id" beats "Product Code" in the same sheet.
 */
function pick(row: Record<string, unknown>, aliases: string[]): unknown {
  const byNormalized = new Map<string, string>();
  for (const key of Object.keys(row)) {
    const normalized = normalizeHeader(key);
    if (!byNormalized.has(normalized)) byNormalized.set(normalized, key);
  }

  for (const alias of aliases) {
    const key = byNormalized.get(normalizeHeader(alias));
    if (key === undefined) continue;
    const value = row[key];
    if (value === undefined || value === null) continue;
    if (String(value).trim() === "") continue;
    return value;
  }
  return undefined;
}

/** Lenient numeric parse for "₹1,250", "18%", "5.0" etc. */
function looseNumber(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(String(value).replace(/[^\d.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

/** "0.05" and "5" both mean 5%. */
function toGstRate(value: unknown): number | null {
  const parsed = looseNumber(value);
  if (parsed === null || parsed < 0) return null;
  return parsed <= 1 ? parsed * 100 : parsed;
}

function stringValue(value: unknown): string {
  return value === undefined || value === null ? "" : String(value).trim();
}

/** Validates parsed sheet rows into product records (pure — used by tests). */
export function parseProductRows(rows: Record<string, unknown>[]): ProductSheetResult {
  const products: ProductInput[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  const seen = new Map<string, number>();

  rows.forEach((row, index) => {
    const rowNumber = index + 2; // header is row 1
    const sku = stringValue(pick(row, SKU_ALIASES));
    const name = stringValue(pick(row, NAME_ALIASES));

    if (!sku && !name) return; // blank spreadsheet row
    if (!sku || !name) {
      errors.push(`Row ${rowNumber}: missing ${!sku ? "SKU" : "product name"}, skipped.`);
      return;
    }

    const parsed = parseProductInput({
      sku,
      name,
      barcode: stringValue(pick(row, BARCODE_ALIASES)) || undefined,
      productCode: stringValue(pick(row, PRODUCT_CODE_ALIASES)) || undefined,
      size: stringValue(pick(row, SIZE_ALIASES)) || undefined,
      color: stringValue(pick(row, COLOR_ALIASES)) || undefined,
      price: looseNumber(pick(row, PRICE_ALIASES)),
      gstRate: toGstRate(pick(row, GST_ALIASES)),
      stockQty: looseNumber(pick(row, STOCK_ALIASES)) ?? 0,
      lowStockThreshold: looseNumber(pick(row, THRESHOLD_ALIASES)) ?? undefined,
    });

    if (!parsed.ok) {
      errors.push(`Row ${rowNumber} (${sku}): ${parsed.error}`);
      return;
    }

    if (seen.has(parsed.value.sku)) {
      warnings.push(
        `Row ${rowNumber}: ${parsed.value.sku} also appears on row ${seen.get(parsed.value.sku)} — the later row wins.`,
      );
      const existingIndex = products.findIndex(
        (product) => product.sku === parsed.value.sku,
      );
      if (existingIndex >= 0) products.splice(existingIndex, 1);
    }
    seen.set(parsed.value.sku, rowNumber);
    products.push(parsed.value);
  });

  return { products, errors, warnings, totalRows: rows.length };
}

/** Reads the first sheet of a CSV/XLSX file and validates every row. */
export async function parseProductFile(file: File): Promise<ProductSheetResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array" });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    return { products: [], errors: ["The file contains no sheets."], warnings: [], totalRows: 0 };
  }

  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
    workbook.Sheets[sheetName],
    { defval: "" },
  );

  if (rows.length === 0) {
    return {
      products: [],
      errors: ["No product rows found in the first sheet."],
      warnings: [],
      totalRows: 0,
    };
  }

  return parseProductRows(rows);
}

/* -------------------------------------------------------------------------- */
/* CSV export                                                                 */
/* -------------------------------------------------------------------------- */

export interface ProductCsvRow {
  sku: string;
  name: string;
  barcode: string | null;
  productCode: string | null;
  size: string | null;
  color: string | null;
  price: number | null;
  gstRate: number | null;
  stockQty: number;
  lowStockThreshold: number;
}

/**
 * Header names match the import aliases, so the downloaded file can be edited
 * and uploaded again without renaming columns.
 */
const CSV_HEADERS = [
  "Sku Id",
  "Name",
  "Barcode",
  "Product Code",
  "Size",
  "Colour",
  "Selling Price",
  "GST %",
  "Quantity",
  "Low Stock Threshold",
] as const;

function escapeCsv(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function productsToCsv(rows: ProductCsvRow[]): string {
  const lines = [CSV_HEADERS.join(",")];
  for (const row of rows) {
    lines.push(
      [
        row.sku,
        row.name,
        row.barcode ?? "",
        row.productCode ?? "",
        row.size ?? "",
        row.color ?? "",
        row.price === null ? "" : String(row.price),
        row.gstRate === null ? "" : String(row.gstRate),
        String(row.stockQty),
        String(row.lowStockThreshold),
      ]
        .map((value) => escapeCsv(value))
        .join(","),
    );
  }
  return lines.join("\n");
}
