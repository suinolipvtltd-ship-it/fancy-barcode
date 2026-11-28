import { getDb } from "@/lib/db";
import type { ProductInput } from "@/lib/productValidation";
import type { AdminProduct } from "@/lib/types";

/**
 * Product management queries (list / create / update / delete / bulk upsert).
 * Stock changes still go through `POST /api/sales`; this module owns the
 * catalogue itself.
 */

const MAX_ROWS = 1000;
const MAX_BULK = 1000;

interface ProductRow {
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
  created_at: string | Date;
  updated_at: string | Date;
}

function toNumberOrNull(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function iso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function toAdminProduct(row: ProductRow): AdminProduct {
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
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

/** Every product (or those matching `search`) for the management table. */
export async function listProducts(search?: string): Promise<AdminProduct[]> {
  const sql = getDb();
  const term = search?.trim().slice(0, 120);

  const rows = (term
    ? await sql`
        SELECT sku, barcode, product_code, name, size, color, price, gst_rate,
               stock_qty, low_stock_threshold, created_at, updated_at
        FROM products
        WHERE sku ILIKE ${`%${term}%`}
           OR COALESCE(barcode, '') ILIKE ${`%${term}%`}
           OR COALESCE(product_code, '') ILIKE ${`%${term}%`}
           OR name ILIKE ${`%${term}%`}
        ORDER BY name ASC, size ASC NULLS LAST, sku ASC
        LIMIT ${MAX_ROWS}
      `
    : await sql`
        SELECT sku, barcode, product_code, name, size, color, price, gst_rate,
               stock_qty, low_stock_threshold, created_at, updated_at
        FROM products
        ORDER BY name ASC, size ASC NULLS LAST, sku ASC
        LIMIT ${MAX_ROWS}
      `) as ProductRow[];

  return rows.map(toAdminProduct);
}

export async function createProduct(input: ProductInput): Promise<AdminProduct> {
  const sql = getDb();
  const rows = (await sql`
    INSERT INTO products (
      sku, barcode, product_code, name, size, color, price, gst_rate,
      stock_qty, low_stock_threshold
    )
    VALUES (
      ${input.sku}, ${input.barcode}, ${input.productCode}, ${input.name},
      ${input.size}, ${input.color}, ${input.price}, ${input.gstRate},
      ${input.stockQty}, ${input.lowStockThreshold}
    )
    RETURNING sku, barcode, product_code, name, size, color, price, gst_rate,
              stock_qty, low_stock_threshold, created_at, updated_at
  `) as ProductRow[];

  return toAdminProduct(rows[0]);
}

/** Updates an existing product. The SKU (the key) is never changed. */
export async function updateProduct(
  sku: string,
  input: ProductInput,
): Promise<AdminProduct | null> {
  const sql = getDb();
  const rows = (await sql`
    UPDATE products
    SET barcode = ${input.barcode},
        product_code = ${input.productCode},
        name = ${input.name},
        size = ${input.size},
        color = ${input.color},
        price = ${input.price},
        gst_rate = ${input.gstRate},
        stock_qty = ${input.stockQty},
        low_stock_threshold = ${input.lowStockThreshold},
        updated_at = NOW()
    WHERE sku = ${sku}
    RETURNING sku, barcode, product_code, name, size, color, price, gst_rate,
              stock_qty, low_stock_threshold, created_at, updated_at
  `) as ProductRow[];

  return rows[0] ? toAdminProduct(rows[0]) : null;
}

/** Deletes the catalogue row. Past `sale_items` keep their SKU text. */
export async function deleteProduct(sku: string): Promise<boolean> {
  const sql = getDb();
  const rows = await sql`DELETE FROM products WHERE sku = ${sku} RETURNING id`;
  return rows.length > 0;
}

/**
 * Inserts or updates many products in one transaction, so a bad row never
 * leaves a half-imported catalogue. Returns how many rows were written.
 */
export async function upsertProducts(inputs: ProductInput[]): Promise<number> {
  if (inputs.length === 0) return 0;
  if (inputs.length > MAX_BULK) {
    throw new Error(`Import at most ${MAX_BULK} products at a time.`);
  }

  const sql = getDb();
  const queries = inputs.map(
    (input) => sql`
      INSERT INTO products (
        sku, barcode, product_code, name, size, color, price, gst_rate,
        stock_qty, low_stock_threshold
      )
      VALUES (
        ${input.sku}, ${input.barcode}, ${input.productCode}, ${input.name},
        ${input.size}, ${input.color}, ${input.price}, ${input.gstRate},
        ${input.stockQty}, ${input.lowStockThreshold}
      )
      ON CONFLICT (sku) DO UPDATE SET
        barcode = EXCLUDED.barcode,
        product_code = COALESCE(EXCLUDED.product_code, products.product_code),
        name = EXCLUDED.name,
        size = EXCLUDED.size,
        color = EXCLUDED.color,
        price = EXCLUDED.price,
        gst_rate = EXCLUDED.gst_rate,
        stock_qty = EXCLUDED.stock_qty,
        low_stock_threshold = EXCLUDED.low_stock_threshold,
        updated_at = NOW()
    `,
  );

  await sql.transaction(queries);
  return inputs.length;
}
