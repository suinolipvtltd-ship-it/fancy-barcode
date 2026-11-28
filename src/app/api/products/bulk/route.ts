import { authenticateRequest } from "@/lib/apiAuth";
import { upsertProducts } from "@/lib/productAdmin";
import { parseProductInput, type ProductInput } from "@/lib/productValidation";

export const dynamic = "force-dynamic";

const MAX_BULK = 1000;

/**
 * POST /api/products/bulk — upsert a validated batch (used by the CSV/XLSX
 * upload). The whole batch is one transaction: either every row lands or none
 * does, so a duplicate barcode cannot leave a half-imported catalogue.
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

  const body = raw as { products?: unknown } | null;
  if (!body || !Array.isArray(body.products) || body.products.length === 0) {
    return Response.json(
      { error: "Field 'products' must be a non-empty array." },
      { status: 400 },
    );
  }
  if (body.products.length > MAX_BULK) {
    return Response.json(
      { error: `Import at most ${MAX_BULK} products at a time.` },
      { status: 400 },
    );
  }

  const products: ProductInput[] = [];
  const errors: string[] = [];

  body.products.forEach((item, index) => {
    const parsed = parseProductInput(item);
    if (parsed.ok) products.push(parsed.value);
    else errors.push(`Row ${index + 1}: ${parsed.error}`);
  });

  if (errors.length > 0) {
    return Response.json(
      { error: "Some rows are invalid — nothing was imported.", errors },
      { status: 400 },
    );
  }

  try {
    const imported = await upsertProducts(products);
    return Response.json({ imported });
  } catch (e) {
    const message = e instanceof Error ? e.message : "";
    const conflict =
      message.includes("idx_products_barcode") ||
      message.includes("duplicate key");
    console.error("POST /api/products/bulk error:", e);
    return Response.json(
      {
        error: conflict
          ? "Two products in the file share a barcode, or a barcode belongs to another product."
          : "Products could not be imported.",
      },
      { status: conflict ? 409 : 500 },
    );
  }
}
