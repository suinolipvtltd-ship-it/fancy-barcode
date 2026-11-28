import { authenticateRequest } from "@/lib/apiAuth";
import { getProductByCode, logPosScan, searchProducts } from "@/lib/pos";
import { createProduct, listProducts } from "@/lib/productAdmin";
import { parseProductInput } from "@/lib/productValidation";

export const dynamic = "force-dynamic";

const MAX_LIMIT = 50;
const DEFAULT_LIMIT = 12;

/**
 * GET /api/products — product lookup for the POS and the product manager.
 *
 *   ?code=LPF498B_2Y        exact barcode/SKU match (used by the scanner)
 *   ?code=...&scan=1        same, and records the scan in inventory_scans
 *   ?q=lemon&limit=12       type-ahead over barcode, SKU, style code and name
 *   ?list=1&q=lemon         full rows for the management table
 */
export async function GET(request: Request) {
  const user = await authenticateRequest(request);
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const params = new URL(request.url).searchParams;
  const code = params.get("code");

  try {
    if (code !== null) {
      if (!code.trim()) {
        return Response.json({ error: "Query parameter 'code' is empty." }, { status: 400 });
      }

      const product = await getProductByCode(code);
      if (!product) {
        return Response.json(
          { error: "Unknown barcode or SKU", code: code.trim() },
          { status: 404 },
        );
      }

      if (params.get("scan") === "1") {
        await logPosScan(product.sku, product.stockQty);
      }

      return Response.json({ product });
    }

    if (params.get("list") === "1") {
      const products = await listProducts(params.get("q") ?? undefined);
      return Response.json({ products });
    }

    const term = params.get("q") ?? "";
    if (!term.trim()) {
      return Response.json({ products: [] });
    }

    const parsedLimit = Number.parseInt(params.get("limit") ?? "", 10);
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(Math.max(parsedLimit, 1), MAX_LIMIT)
      : DEFAULT_LIMIT;

    return Response.json({ products: await searchProducts(term, limit) });
  } catch (e) {
    console.error("GET /api/products error:", e);
    return Response.json({ error: "Product lookup failed." }, { status: 500 });
  }
}

/**
 * POST /api/products — creates one product. Returns 409 when the SKU or
 * barcode already belongs to another product.
 */
export async function POST(request: Request) {
  const user = await authenticateRequest(request);
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = parseProductInput(raw);
  if (!parsed.ok) {
    return Response.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const product = await createProduct(parsed.value);
    return Response.json({ product }, { status: 201 });
  } catch (e) {
    const message = e instanceof Error ? e.message : "";
    const conflict =
      message.includes("idx_products_barcode") ||
      message.includes("products_sku_key") ||
      message.includes("duplicate key");
    console.error("POST /api/products error:", e);
    return Response.json(
      {
        error: conflict
          ? "That SKU or barcode is already used by another product."
          : "Product could not be saved.",
      },
      { status: conflict ? 409 : 500 },
    );
  }
}
