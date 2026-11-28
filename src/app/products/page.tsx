import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { listProducts } from "@/lib/productAdmin";
import ProductManager from "@/components/ProductManager";
import type { AdminProduct } from "@/lib/types";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Products",
};

export default async function ProductsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  let products: AdminProduct[] = [];
  let error: string | null = null;

  try {
    products = await listProducts();
  } catch (e) {
    console.error("ProductsPage load error:", e);
    error = e instanceof Error ? e.message : "Products could not be loaded.";
  }

  return (
    <main className="w-full flex-1 bg-gray-50 pb-16">
      <div className="mx-auto w-full max-w-6xl px-4 py-8">
        <header className="mb-6">
          <h1 className="text-xl font-semibold text-gray-900">Products</h1>
          <p className="mt-1 text-sm text-gray-500">
            Manage the catalogue used by barcode labels and the POS — add, edit or
            delete products, import a spreadsheet, or download the current list as
            CSV.
          </p>
        </header>

        {error ? (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        ) : (
          <ProductManager initial={products} />
        )}
      </div>
    </main>
  );
}
