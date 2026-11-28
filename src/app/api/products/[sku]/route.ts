import { authenticateRequest } from "@/lib/apiAuth";
import { deleteProduct, updateProduct } from "@/lib/productAdmin";
import { parseProductInput } from "@/lib/productValidation";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ sku: string }> };

/** The SKU in the URL is the product's key; it is never changed by an edit. */
async function skuFrom(ctx: RouteContext): Promise<string> {
  const { sku } = await ctx.params;
  return decodeURIComponent(sku);
}

/** PATCH /api/products/[sku] — update every editable field of one product. */
export async function PATCH(request: Request, ctx: RouteContext) {
  const user = await authenticateRequest(request);
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sku = await skuFrom(ctx);

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = parseProductInput(raw, { skuOverride: sku });
  if (!parsed.ok) {
    return Response.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const product = await updateProduct(parsed.value.sku, parsed.value);
    if (!product) {
      return Response.json({ error: "Product not found." }, { status: 404 });
    }
    return Response.json({ product });
  } catch (e) {
    const message = e instanceof Error ? e.message : "";
    const conflict =
      message.includes("idx_products_barcode") ||
      message.includes("duplicate key");
    console.error("PATCH /api/products/[sku] error:", e);
    return Response.json(
      {
        error: conflict
          ? "That barcode is already used by another product."
          : "Product could not be saved.",
      },
      { status: conflict ? 409 : 500 },
    );
  }
}

/** DELETE /api/products/[sku] — removes the catalogue row. */
export async function DELETE(request: Request, ctx: RouteContext) {
  const user = await authenticateRequest(request);
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sku = await skuFrom(ctx);

  try {
    const deleted = await deleteProduct(sku);
    if (!deleted) {
      return Response.json({ error: "Product not found." }, { status: 404 });
    }
    return Response.json({ deleted: true, sku });
  } catch (e) {
    console.error("DELETE /api/products/[sku] error:", e);
    return Response.json({ error: "Product could not be deleted." }, { status: 500 });
  }
}
