import { getDb } from "@/lib/db";
import type { PosProduct } from "@/lib/types";

/**
 * Server-only product lookups for the POS. Products are matched on the printed
 * barcode first, then the SKU, then (for typing) the name / style code.
 */

export interface PosProductRow {
  sku: string;
  barcode: string | null;
  product_code: string | null;
  name: string;
  size: string | null;
  color: string | null;
  price: string | number | null;
  gst_rate: string | number | null;
  stock_qty: number | string;
  low_stock_threshold: number | string;
}

function toNumberOrNull(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Maps a `products` row to the JSON shape the POS consumes. */
export function toPosProduct(row: PosProductRow): PosProduct {
  const stockQty = Number(row.stock_qty ?? 0);
  const lowStockThreshold = Number(row.low_stock_threshold ?? 3);
  return {
    sku: row.sku,
    barcode: row.barcode ?? null,
    productCode: row.product_code ?? null,
    name: row.name,
    size: row.size ?? null,
    color: row.color ?? null,
    price: toNumberOrNull(row.price),
    gstRate: toNumberOrNull(row.gst_rate),
    stockQty: Number.isFinite(stockQty) ? stockQty : 0,
    lowStockThreshold: Number.isFinite(lowStockThreshold) ? lowStockThreshold : 3,
    lowStock: stockQty <= lowStockThreshold,
  };
}

/** Escapes ILIKE wildcards so a typed "%" does not match everything. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`);
}

/**
 * Search for products by barcode, SKU, style code or name. Exact barcode/SKU
 * hits are listed first so pressing Enter on a scanned value picks the right
 * variant when several share a name.
 */
export async function searchProducts(
  rawTerm: string,
  limit = 12,
): Promise<PosProduct[]> {
  const term = rawTerm.trim().slice(0, 120);
  if (!term) return [];

  const escaped = escapeLike(term);
  const exact = term.toUpperCase();
  const contains = `%${escaped}%`;
  const startsWith = `${escaped}%`;
  const sql = getDb();

  const rows = (await sql`
    SELECT sku, barcode, product_code, name, size, color, price, gst_rate,
           stock_qty, low_stock_threshold
    FROM products
    WHERE UPPER(sku) = ${exact}
       OR UPPER(COALESCE(barcode, '')) = ${exact}
       OR sku ILIKE ${contains}
       OR COALESCE(barcode, '') ILIKE ${contains}
       OR COALESCE(product_code, '') ILIKE ${contains}
       OR name ILIKE ${contains}
    ORDER BY
      CASE
        WHEN UPPER(sku) = ${exact} OR UPPER(COALESCE(barcode, '')) = ${exact} THEN 0
        WHEN sku ILIKE ${startsWith} OR COALESCE(barcode, '') ILIKE ${startsWith} THEN 1
        ELSE 2
      END,
      name ASC,
      size ASC NULLS LAST,
      color ASC NULLS LAST
    LIMIT ${limit}
  `) as PosProductRow[];

  return rows.map(toPosProduct);
}

/**
 * Exact lookup by scanned barcode or SKU. Deliberately does NOT fall back to a
 * name search: a scanner must never silently bill a different product.
 */
export async function getProductByCode(rawCode: string): Promise<PosProduct | null> {
  const code = rawCode.trim().slice(0, 128);
  if (!code) return null;

  const upper = code.toUpperCase();
  const sql = getDb();
  const rows = (await sql`
    SELECT sku, barcode, product_code, name, size, color, price, gst_rate,
           stock_qty, low_stock_threshold
    FROM products
    WHERE UPPER(sku) = ${upper}
       OR UPPER(COALESCE(barcode, '')) = ${upper}
    LIMIT 1
  `) as PosProductRow[];

  return rows[0] ? toPosProduct(rows[0]) : null;
}

/**
 * Records an availability scan in `inventory_scans` (source "pos"). Best
 * effort — a logging failure must never break the lookup.
 */
export async function logPosScan(sku: string, stockQty: number | null): Promise<void> {
  try {
    const sql = getDb();
    await sql`
      INSERT INTO inventory_scans (sku, stock_qty, source)
      VALUES (${sku}, ${stockQty}, 'pos')
    `;
  } catch (e) {
    console.error("POS scan log failed:", e);
  }
}
