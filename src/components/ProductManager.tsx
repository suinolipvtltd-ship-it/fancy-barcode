"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { formatMoney } from "@/lib/posMath";
import { parseProductFile, type ProductSheetResult } from "@/lib/productSheet";
import type { AdminProduct } from "@/lib/types";

interface Props {
  initial: AdminProduct[];
}

type Notice = { kind: "info" | "error"; text: string } | null;

/** Triggers the server-side CSV download (Content-Disposition: attachment). */
function downloadCsv() {
  window.location.assign("/api/products/export");
}

/* -------------------------------------------------------------------------- */
/* Form                                                                       */
/* -------------------------------------------------------------------------- */

interface Draft {
  sku: string;
  name: string;
  barcode: string;
  productCode: string;
  size: string;
  color: string;
  price: string;
  gstRate: string;
  stockQty: string;
  lowStockThreshold: string;
}

function draftFrom(product: AdminProduct | null): Draft {
  return {
    sku: product?.sku ?? "",
    name: product?.name ?? "",
    barcode: product?.barcode ?? "",
    productCode: product?.productCode ?? "",
    size: product?.size ?? "",
    color: product?.color ?? "",
    price: product?.price === null || product?.price === undefined ? "" : String(product.price),
    gstRate:
      product?.gstRate === null || product?.gstRate === undefined ? "" : String(product.gstRate),
    stockQty: String(product?.stockQty ?? 0),
    lowStockThreshold: String(product?.lowStockThreshold ?? 3),
  };
}

const fieldClass =
  "mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";

function ProductForm({
  product,
  onSaved,
  onCancel,
}: {
  product: AdminProduct | null;
  onSaved: (product: AdminProduct, created: boolean) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftFrom(product));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editing = product !== null;

  const update = (patch: Partial<Draft>) =>
    setDraft((previous) => ({ ...previous, ...patch }));

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSaving(true);

    const payload = {
      sku: draft.sku.trim(),
      name: draft.name.trim(),
      barcode: draft.barcode.trim() || undefined,
      productCode: draft.productCode.trim() || undefined,
      size: draft.size.trim() || undefined,
      color: draft.color.trim() || undefined,
      price: draft.price.trim() === "" ? null : Number(draft.price),
      gstRate: draft.gstRate.trim() === "" ? null : Number(draft.gstRate),
      stockQty: draft.stockQty.trim() === "" ? 0 : Number(draft.stockQty),
      lowStockThreshold:
        draft.lowStockThreshold.trim() === "" ? 3 : Number(draft.lowStockThreshold),
    };

    try {
      const response = await fetch(
        editing ? `/api/products/${encodeURIComponent(product.sku)}` : "/api/products",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = (await response.json().catch(() => ({}))) as {
        product?: AdminProduct;
        error?: string;
      };
      if (!response.ok || !data.product) {
        throw new Error(data.error || "The product could not be saved.");
      }
      onSaved(data.product, !editing);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The product could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={editing ? "Edit product" : "Add product"}
    >
      <form
        onSubmit={submit}
        className="w-full max-w-2xl rounded-xl bg-white p-5 shadow-xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-gray-900">
            {editing ? `Edit ${product.sku}` : "Add product"}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            className="rounded px-2 py-1 text-sm text-gray-500 hover:bg-gray-100"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="pf-sku" className="text-xs font-medium text-gray-600">
              SKU *
            </label>
            <input
              id="pf-sku"
              value={draft.sku}
              onChange={(event) => update({ sku: event.target.value })}
              disabled={editing}
              required
              className={`${fieldClass} font-mono disabled:bg-gray-100 disabled:text-gray-500`}
            />
          </div>
          <div>
            <label htmlFor="pf-name" className="text-xs font-medium text-gray-600">
              Product name *
            </label>
            <input
              id="pf-name"
              value={draft.name}
              onChange={(event) => update({ name: event.target.value })}
              required
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="pf-barcode" className="text-xs font-medium text-gray-600">
              Barcode
            </label>
            <input
              id="pf-barcode"
              value={draft.barcode}
              onChange={(event) => update({ barcode: event.target.value })}
              placeholder="Defaults to the SKU"
              className={`${fieldClass} font-mono`}
            />
          </div>
          <div>
            <label htmlFor="pf-product-code" className="text-xs font-medium text-gray-600">
              Product code (style)
            </label>
            <input
              id="pf-product-code"
              value={draft.productCode}
              onChange={(event) => update({ productCode: event.target.value })}
              className={`${fieldClass} font-mono`}
            />
          </div>
          <div>
            <label htmlFor="pf-size" className="text-xs font-medium text-gray-600">
              Size
            </label>
            <input
              id="pf-size"
              value={draft.size}
              onChange={(event) => update({ size: event.target.value })}
              placeholder="e.g. 2 Y or M"
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="pf-color" className="text-xs font-medium text-gray-600">
              Colour
            </label>
            <input
              id="pf-color"
              value={draft.color}
              onChange={(event) => update({ color: event.target.value })}
              placeholder="e.g. Green"
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="pf-price" className="text-xs font-medium text-gray-600">
              Selling price (₹)
            </label>
            <input
              id="pf-price"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={draft.price}
              onChange={(event) => update({ price: event.target.value })}
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="pf-gst" className="text-xs font-medium text-gray-600">
              GST %
            </label>
            <input
              id="pf-gst"
              type="number"
              min="0"
              max="100"
              step="0.01"
              inputMode="decimal"
              value={draft.gstRate}
              onChange={(event) => update({ gstRate: event.target.value })}
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="pf-stock" className="text-xs font-medium text-gray-600">
              Stock quantity
            </label>
            <input
              id="pf-stock"
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              value={draft.stockQty}
              onChange={(event) => update({ stockQty: event.target.value })}
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="pf-threshold" className="text-xs font-medium text-gray-600">
              Low-stock alert at
            </label>
            <input
              id="pf-threshold"
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              value={draft.lowStockThreshold}
              onChange={(event) => update({ lowStockThreshold: event.target.value })}
              className={fieldClass}
            />
          </div>
        </div>

        {error && (
          <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? "Saving…" : editing ? "Save changes" : "Add product"}
          </button>
        </div>
      </form>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Bulk upload                                                                */
/* -------------------------------------------------------------------------- */

function BulkUpload({
  onImported,
  onClose,
}: {
  onImported: (count: number) => void;
  onClose: () => void;
}) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [result, setResult] = useState<ProductSheetResult | null>(null);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleFile = async (file: File) => {
    setFileName(file.name);
    setResult(null);
    setError(null);
    setParsing(true);
    try {
      setResult(await parseProductFile(file));
    } catch {
      setError("That file could not be read. Use a .csv or .xlsx file.");
    } finally {
      setParsing(false);
    }
  };

  const handleImport = async () => {
    if (!result || result.products.length === 0) return;
    setImporting(true);
    setError(null);
    try {
      const response = await fetch("/api/products/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ products: result.products }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        imported?: number;
        error?: string;
      };
      if (!response.ok || typeof data.imported !== "number") {
        throw new Error(data.error || "The products could not be imported.");
      }
      onImported(data.imported);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The products could not be imported.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Bulk upload products"
    >
      <div className="w-full max-w-2xl rounded-xl bg-white p-5 shadow-xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-gray-900">Bulk upload</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded px-2 py-1 text-sm text-gray-500 hover:bg-gray-100"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <p className="text-sm text-gray-600">
          Upload a <strong>.csv</strong> or <strong>.xlsx</strong> with the usual product
          columns (Sku Id, Name, Barcode, Product Code, Size, Colour, Selling Price, GST %,
          Quantity). Rows that share a Product Code are variants of the same product.
          Existing SKUs are updated; new ones are added.
        </p>

        <div className="mt-3 flex flex-wrap gap-2">
          <input
            ref={inputRef}
            type="file"
            accept=".csv,.xlsx"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void handleFile(file);
              event.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50"
          >
            Choose file
          </button>
          <button
            type="button"
            onClick={downloadCsv}
            className="rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50"
          >
            Download current CSV
          </button>
          {fileName && (
            <span className="self-center truncate text-xs text-gray-500">{fileName}</span>
          )}
        </div>

        {parsing && <p className="mt-3 text-sm text-gray-500">Reading file…</p>}

        {result && (
          <div className="mt-4">
            <p className="text-sm text-gray-700">
              <strong>{result.products.length}</strong> product
              {result.products.length === 1 ? "" : "s"} ready to import
              {result.totalRows > 0
                ? ` (${result.totalRows} data row${result.totalRows === 1 ? "" : "s"} found)`
                : ""}
              .
            </p>

            {result.products.length > 0 && (
              <div className="mt-2 max-h-56 overflow-auto rounded-md border border-gray-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 text-gray-500">
                    <tr>
                      <th className="px-2 py-1.5">SKU</th>
                      <th className="px-2 py-1.5">Name</th>
                      <th className="px-2 py-1.5">Size</th>
                      <th className="px-2 py-1.5">Colour</th>
                      <th className="px-2 py-1.5 text-right">Price</th>
                      <th className="px-2 py-1.5 text-right">Qty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.products.slice(0, 8).map((product) => (
                      <tr key={product.sku} className="border-t border-gray-100">
                        <td className="px-2 py-1.5 font-mono">{product.sku}</td>
                        <td className="max-w-[16rem] truncate px-2 py-1.5">{product.name}</td>
                        <td className="px-2 py-1.5">{product.size ?? "—"}</td>
                        <td className="px-2 py-1.5">{product.color ?? "—"}</td>
                        <td className="px-2 py-1.5 text-right">
                          {product.price === null ? "—" : formatMoney(product.price)}
                        </td>
                        <td className="px-2 py-1.5 text-right">{product.stockQty}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {result.errors.length > 0 && (
              <div className="mt-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
                <p className="font-medium">
                  {result.errors.length} row{result.errors.length === 1 ? "" : "s"} skipped
                </p>
                <ul className="mt-1 list-disc pl-4">
                  {result.errors.slice(0, 6).map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
                {result.errors.length > 6 && <p>…and {result.errors.length - 6} more.</p>}
              </div>
            )}

            {result.warnings.length > 0 && (
              <div className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <ul className="list-disc pl-4">
                  {result.warnings.slice(0, 4).map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {error && (
          <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleImport()}
            disabled={importing || !result || result.products.length === 0}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {importing
              ? "Importing…"
              : `Import ${result?.products.length ?? 0} product${
                  result?.products.length === 1 ? "" : "s"
                }`}
          </button>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Manager                                                                    */
/* -------------------------------------------------------------------------- */

export default function ProductManager({ initial }: Props) {
  const [products, setProducts] = useState<AdminProduct[]>(initial);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [editor, setEditor] = useState<{ product: AdminProduct | null } | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  const totals = useMemo(() => {
    const stock = products.reduce((sum, product) => sum + product.stockQty, 0);
    const low = products.filter((product) => product.lowStock).length;
    return { stock, low };
  }, [products]);

  const load = useCallback(async (term: string) => {
    try {
      setLoading(true);
      const params = new URLSearchParams({ list: "1" });
      if (term.trim()) params.set("q", term.trim());
      const response = await fetch(`/api/products?${params.toString()}`);
      if (!response.ok) throw new Error("Could not load products.");
      const data = (await response.json()) as { products?: AdminProduct[] };
      setProducts(data.products ?? []);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load products.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Debounced server-side search. The empty query reloads the full catalogue.
  useEffect(() => {
    const term = query.trim();
    const timer = window.setTimeout(() => {
      void load(term);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query, load]);

  const handleSaved = useCallback((product: AdminProduct, created: boolean) => {
    setProducts((previous) => {
      const rest = previous.filter((row) => row.sku !== product.sku);
      return [product, ...rest].sort((a, b) => a.name.localeCompare(b.name));
    });
    setEditor(null);
    setNotice({
      kind: "info",
      text: `${product.name} ${created ? "added" : "updated"}.`,
    });
  }, []);

  const handleDelete = useCallback(async (product: AdminProduct) => {
    if (!window.confirm(`Delete ${product.name} (${product.sku})?`)) return;
    setDeleting(product.sku);
    setError(null);
    try {
      const response = await fetch(
        `/api/products/${encodeURIComponent(product.sku)}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "The product could not be deleted.");
      }
      setProducts((previous) => previous.filter((row) => row.sku !== product.sku));
      setNotice({ kind: "info", text: `${product.name} deleted.` });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The product could not be deleted.");
    } finally {
      setDeleting(null);
    }
  }, []);

  return (
    <div>
      {editor && (
        <ProductForm
          product={editor.product}
          onSaved={handleSaved}
          onCancel={() => setEditor(null)}
        />
      )}
      {bulkOpen && (
        <BulkUpload
          onClose={() => setBulkOpen(false)}
          onImported={(count) => {
            setBulkOpen(false);
            setNotice({ kind: "info", text: `${count} product${count === 1 ? "" : "s"} imported.` });
            void load(query);
          }}
        />
      )}

      {notice && (
        <div
          role="status"
          className={`mb-4 rounded-lg px-3 py-2 text-sm ${
            notice.kind === "error" ? "bg-red-50 text-red-700" : "bg-blue-50 text-blue-700"
          }`}
        >
          {notice.text}
        </div>
      )}

      {error && (
        <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      <section className="rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-gray-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by name, SKU, barcode or style code…"
              autoComplete="off"
              aria-label="Search products"
              className="min-w-0 flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            {loading && <span className="text-xs text-gray-400">Loading…</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setEditor({ product: null })}
              className="rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Add product
            </button>
            <button
              type="button"
              onClick={() => setBulkOpen(true)}
              className="rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              Bulk upload
            </button>
            <button
              type="button"
              onClick={downloadCsv}
              className="rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              Download CSV
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-4 border-b border-gray-100 px-4 py-2 text-xs text-gray-500">
          <span>
            <strong className="text-gray-900">{products.length}</strong> product
            {products.length === 1 ? "" : "s"}
          </span>
          <span>
            <strong className="text-gray-900">{totals.stock}</strong> units in stock
          </span>
          {totals.low > 0 && (
            <span className="text-red-600">
              <strong>{totals.low}</strong> low on stock
            </span>
          )}
        </div>

        {products.length === 0 ? (
          <div className="p-10 text-center text-sm text-gray-500">
            {query.trim()
              ? `No products match “${query.trim()}”.`
              : "No products yet. Add one, or upload a CSV/XLSX file."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-190 text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Product</th>
                  <th className="px-4 py-2 font-medium">SKU / barcode</th>
                  <th className="px-4 py-2 font-medium">Size</th>
                  <th className="px-4 py-2 font-medium">Colour</th>
                  <th className="px-4 py-2 text-right font-medium">Price</th>
                  <th className="px-4 py-2 text-right font-medium">GST</th>
                  <th className="px-4 py-2 text-right font-medium">Stock</th>
                  <th className="px-4 py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {products.map((product) => (
                  <tr key={product.sku} className="border-t border-gray-100 align-top">
                    <td className="px-4 py-3">
                      <p className="font-medium text-gray-900">{product.name}</p>
                      {product.productCode && (
                        <p className="text-xs text-gray-400">Style {product.productCode}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-gray-600">
                      <p>{product.sku}</p>
                      {product.barcode && product.barcode !== product.sku && (
                        <p className="text-gray-400">bc {product.barcode}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-gray-700">{product.size ?? "—"}</td>
                    <td className="px-4 py-3 text-gray-700">{product.color ?? "—"}</td>
                    <td className="px-4 py-3 text-right text-gray-900">
                      {product.price === null ? "—" : formatMoney(product.price)}
                    </td>
                    <td className="px-4 py-3 text-right text-gray-600">
                      {product.gstRate === null ? "—" : `${product.gstRate}%`}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span
                        className={
                          product.lowStock
                            ? "font-semibold text-red-600"
                            : "text-gray-900"
                        }
                      >
                        {product.stockQty}
                      </span>
                      {product.lowStock && (
                        <span className="ml-1 text-xs text-red-500">low</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditor({ product })}
                          className="rounded border border-gray-300 px-2 py-1 text-xs text-gray-700 hover:bg-gray-50"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(product)}
                          disabled={deleting === product.sku}
                          className="rounded border border-red-200 px-2 py-1 text-xs text-red-600 hover:bg-red-50 disabled:opacity-50"
                        >
                          {deleting === product.sku ? "Deleting…" : "Delete"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
