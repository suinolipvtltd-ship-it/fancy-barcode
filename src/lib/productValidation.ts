import { isValidSku, normalizeSku } from "@/lib/inventory";

/**
 * Runtime validation for products. Shared by the CRUD API and the bulk
 * importer so a row that passes in the browser cannot be rejected later.
 * No database imports — safe to use from client components and tests.
 */

export interface ProductInput {
  sku: string;
  /** Value encoded in the barcode; defaults to the SKU when omitted. */
  barcode: string | null;
  /** Parent style code shared by size variants. */
  productCode: string | null;
  name: string;
  size: string | null;
  /** Colour variant, e.g. "Green" or "Beige". */
  color: string | null;
  price: number | null;
  gstRate: number | null;
  stockQty: number;
  lowStockThreshold: number;
}

export type ParseProductResult =
  | { ok: true; value: ProductInput }
  | { ok: false; error: string };

const MAX_SKU = 128;
const MAX_NAME = 255;
const MAX_SIZE = 32;
const MAX_COLOR = 32;
const MAX_BARCODE = 128;
const MAX_PRODUCT_CODE = 128;

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

/** Trimmed string, or null when blank. Rejects non-strings. */
function text(value: unknown, max: number): string | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value === "number") return String(value).slice(0, max);
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

/** Accepts numbers and numeric strings ("12", "12.5"). */
function numberValue(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const parsed =
    typeof value === "number" ? value : Number(String(value).trim());
  return Number.isFinite(parsed) ? parsed : null;
}

function intValue(value: unknown, fallback: number): number | null {
  const parsed = numberValue(value);
  if (parsed === null) return fallback;
  if (parsed < 0) return null;
  return Math.floor(parsed);
}

/**
 * Validates one product. `skuOverride` lets PATCH keep the SKU from the URL
 * immutable while still validating the rest of the body.
 */
export function parseProductInput(
  raw: unknown,
  options: { skuOverride?: string } = {},
): ParseProductResult {
  const record = asRecord(raw);
  if (!record) return { ok: false, error: "Product must be a JSON object." };

  const rawSku =
    options.skuOverride !== undefined
      ? options.skuOverride
      : text(record.sku, MAX_SKU);
  if (rawSku === undefined) return { ok: false, error: "Field 'sku' must be a string." };
  if (!rawSku) return { ok: false, error: "Field 'sku' is required." };

  const sku = normalizeSku(rawSku);
  if (!isValidSku(sku)) {
    return {
      ok: false,
      error:
        "Field 'sku' must be 1–128 characters using letters, numbers, dot, underscore or dash.",
    };
  }

  const name = text(record.name, MAX_NAME);
  if (name === undefined) return { ok: false, error: "Field 'name' must be a string." };
  if (!name) return { ok: false, error: "Field 'name' is required." };

  const barcode = text(record.barcode, MAX_BARCODE);
  if (barcode === undefined) {
    return { ok: false, error: "Field 'barcode' must be a string." };
  }

  const productCodeText = text(
    record.productCode ?? record.product_code,
    MAX_PRODUCT_CODE,
  );
  if (productCodeText === undefined) {
    return { ok: false, error: "Field 'productCode' must be a string." };
  }
  const productCode = productCodeText;

  const sizeText = text(record.size, MAX_SIZE);
  if (sizeText === undefined) return { ok: false, error: "Field 'size' must be a string." };
  const size = sizeText;

  const colorText = text(record.color ?? record.colour, MAX_COLOR);
  if (colorText === undefined) {
    return { ok: false, error: "Field 'color' must be a string." };
  }
  const color = colorText;

  const price = numberValue(record.price);
  if (record.price !== undefined && record.price !== null && record.price !== "" && price === null) {
    return { ok: false, error: "Field 'price' must be a number." };
  }
  if (price !== null && price < 0) {
    return { ok: false, error: "Field 'price' cannot be negative." };
  }

  const gstRate = numberValue(record.gstRate ?? record.gst_rate);
  if (gstRate !== null && (gstRate < 0 || gstRate > 100)) {
    return { ok: false, error: "Field 'gstRate' must be between 0 and 100." };
  }

  const stockQty = intValue(record.stockQty ?? record.stock_qty, 0);
  if (stockQty === null) {
    return { ok: false, error: "Field 'stockQty' must be a whole number >= 0." };
  }

  const lowStockThreshold = intValue(
    record.lowStockThreshold ?? record.low_stock_threshold,
    3,
  );
  if (lowStockThreshold === null) {
    return { ok: false, error: "Field 'lowStockThreshold' must be a whole number >= 0." };
  }

  return {
    ok: true,
    value: {
      sku,
      // A blank barcode falls back to the SKU, which is what the label
      // generator prints — so every product stays scannable.
      barcode: barcode ? barcode.toUpperCase() : sku,
      productCode: productCode ? productCode.toUpperCase() : null,
      name,
      size,
      color,
      price: price === null ? null : Math.round(price * 100) / 100,
      gstRate: gstRate === null ? null : Math.round(gstRate * 100) / 100,
      stockQty,
      lowStockThreshold,
    },
  };
}
