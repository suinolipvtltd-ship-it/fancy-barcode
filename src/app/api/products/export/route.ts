import { authenticateRequest } from "@/lib/apiAuth";
import { listProducts } from "@/lib/productAdmin";
import { productsToCsv } from "@/lib/productSheet";

export const dynamic = "force-dynamic";

/**
 * GET /api/products/export — downloads the whole catalogue as CSV.
 *
 * Column names match the import aliases, so the file can be edited in Excel
 * and uploaded again through the product manager.
 */
export async function GET(request: Request) {
  const user = await authenticateRequest(request);
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const products = await listProducts();
    const csv = productsToCsv(products);
    const today = new Date().toISOString().slice(0, 10);

    return new Response(`\uFEFF${csv}`, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="products-${today}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("GET /api/products/export error:", e);
    return Response.json(
      { error: "Products could not be exported." },
      { status: 500 },
    );
  }
}
