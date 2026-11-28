"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import BarcodeScanner from "@/components/BarcodeScanner";
import { generateInvoicePdf } from "@/lib/invoicePdf";
import {
  buildBillMessage,
  buildInvoiceNumber,
  computeTotals,
  formatMoney,
  invoiceFileName,
  lineTotal,
  whatsappBillLink,
} from "@/lib/posMath";
import type {
  InvoiceData,
  PosCartItem,
  PosPaymentMethod,
  PosProduct,
} from "@/lib/types";

const PAYMENT_METHODS: { value: PosPaymentMethod; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "card", label: "Card" },
  { value: "other", label: "Other" },
];

type Notice = { kind: "info" | "error"; text: string } | null;

interface LookupState {
  code: string;
  loading: boolean;
  product: PosProduct | null;
  error: string | null;
}

interface CompletedBill {
  invoice: InvoiceData;
  saleId: string;
  blobUrl: string;
  warnings: string[];
}

function downloadBlob(url: string, fileName: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function stockLabel(product: PosProduct): string {
  return `${product.stockQty} in stock`;
}

export default function PosTerminal() {
  // Search
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PosProduct[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Scanner + availability check
  const [scanner, setScanner] = useState<"add" | "check" | null>(null);
  const [lookup, setLookup] = useState<LookupState | null>(null);

  // Bill
  const [items, setItems] = useState<PosCartItem[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerNote, setCustomerNote] = useState("");
  const [discountInput, setDiscountInput] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PosPaymentMethod>("cash");
  const [notice, setNotice] = useState<Notice>(null);

  // Checkout
  const [saving, setSaving] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [completed, setCompleted] = useState<CompletedBill | null>(null);
  const invoiceNumberRef = useRef<string | null>(null);

  const totals = useMemo(
    () => computeTotals(items, Number.parseFloat(discountInput) || 0),
    [items, discountInput],
  );

  /* --------------------------------- search -------------------------------- */

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setResults([]);
      setSearching(false);
      setSearchError(null);
      return;
    }

    const controller = new AbortController();
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/products?q=${encodeURIComponent(term)}&limit=12`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error("Search failed");
        const data = (await response.json()) as { products?: PosProduct[] };
        setResults(data.products ?? []);
        setSearchError(null);
      } catch (error) {
        if ((error as Error).name !== "AbortError") {
          setResults([]);
          setSearchError("Product search failed. Try again.");
        }
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 250);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query]);

  /* ---------------------------------- cart --------------------------------- */

  const addProduct = useCallback(
    (product: PosProduct) => {
      const existing = items.find((item) => item.sku === product.sku);

      if (existing) {
        if (existing.stockQty !== null && existing.qty >= existing.stockQty) {
          setNotice({
            kind: "error",
            text: `Only ${existing.stockQty} in stock for ${product.name}.`,
          });
          return;
        }
        setItems((prev) =>
          prev.map((item) =>
            item.sku === product.sku ? { ...item, qty: item.qty + 1 } : item,
          ),
        );
        setNotice({ kind: "info", text: `${product.name} — qty ${existing.qty + 1}.` });
        return;
      }

      setItems((prev) => [
        ...prev,
        {
          key: product.sku,
          sku: product.sku,
          barcode: product.barcode,
          name: product.name,
          size: product.size,
          color: product.color,
          unitPrice: product.price ?? 0,
          gstRate: product.gstRate,
          qty: 1,
          stockQty: product.stockQty,
        },
      ]);
      setNotice({
        kind: "info",
        text:
          product.price === null
            ? `${product.name} added — no price set, enter it in the bill.`
            : `${product.name} added to bill.`,
      });
    },
    [items],
  );

  const changeQty = useCallback((key: string, delta: number) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.key !== key) return item;
        const next = item.qty + delta;
        const capped =
          item.stockQty !== null ? Math.min(next, item.stockQty) : next;
        return { ...item, qty: Math.max(1, capped) };
      }),
    );
  }, []);

  const updatePrice = useCallback((key: string, price: number) => {
    setItems((prev) =>
      prev.map((item) =>
        item.key === key
          ? { ...item, unitPrice: Number.isFinite(price) ? Math.max(price, 0) : 0 }
          : item,
      ),
    );
  }, []);

  const removeItem = useCallback((key: string) => {
    setItems((prev) => prev.filter((item) => item.key !== key));
  }, []);

  const clearBill = useCallback(() => {
    setItems([]);
    setDiscountInput("");
    setNotice(null);
    setCheckoutError(null);
  }, []);

  /* ------------------------------ scan lookup ------------------------------ */

  const handleScanDetect = useCallback(
    async (rawCode: string) => {
      const mode = scanner;
      setScanner(null);
      const code = rawCode.trim();
      if (!code) return;

      setLookup({ code, loading: true, product: null, error: null });

      try {
        const response = await fetch(
          `/api/products?code=${encodeURIComponent(code)}&scan=1`,
        );
        if (response.status === 404) {
          setLookup({
            code,
            loading: false,
            product: null,
            error: `No product found for “${code}”.`,
          });
          return;
        }
        if (!response.ok) throw new Error("lookup failed");
        const data = (await response.json()) as { product: PosProduct };

        if (mode === "add") {
          addProduct(data.product);
          setLookup(null);
        } else {
          setLookup({ code, loading: false, product: data.product, error: null });
        }
      } catch {
        setLookup({
          code,
          loading: false,
          product: null,
          error: "Product lookup failed. Check the connection and try again.",
        });
      }
    },
    [scanner, addProduct],
  );

  /* -------------------------------- checkout ------------------------------- */

  const handleCheckout = useCallback(async () => {
    setCheckoutError(null);
    setNotice(null);

    if (items.length === 0) {
      setCheckoutError("Add at least one product to the bill.");
      return;
    }
    if (items.some((item) => !(item.unitPrice > 0))) {
      setCheckoutError("Every item needs a price greater than zero.");
      return;
    }

    setSaving(true);

    const invoiceNumber =
      invoiceNumberRef.current ??
      buildInvoiceNumber(new Date(), Math.random().toString(36).slice(2, 8));
    invoiceNumberRef.current = invoiceNumber;

    const invoice: InvoiceData = {
      invoiceNumber,
      date: new Date().toISOString(),
      customerName: customerName.trim() || null,
      customerPhone: customerPhone.trim() || null,
      lines: items.map((item) => ({
        name: item.name,
        sku: item.sku,
        size: item.size,
        color: item.color,
        qty: item.qty,
        unitPrice: item.unitPrice,
        gstRate: item.gstRate,
      })),
      subtotal: totals.subtotal,
      discount: totals.discount,
      taxAmount: totals.taxAmount,
      total: totals.total,
      paymentMethod,
    };

    try {
      const response = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: "pos",
          externalId: invoice.invoiceNumber,
          customer: {
            name: invoice.customerName ?? undefined,
            phone: invoice.customerPhone ?? undefined,
            note: customerNote.trim() || undefined,
          },
          items: items.map((item) => ({
            sku: item.sku,
            name: item.name,
            size: item.size,
            color: item.color,
            qty: item.qty,
            unitPrice: item.unitPrice,
          })),
          totalAmount: totals.total,
          subtotal: totals.subtotal,
          discount: totals.discount,
          taxAmount: totals.taxAmount,
          paymentMethod,
        }),
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(data.error || "The bill could not be saved.");
      }

      const data = (await response.json()) as {
        saleId: string;
        warnings?: string[];
      };

      let blobUrl = "";
      try {
        const blob = await generateInvoicePdf(invoice);
        blobUrl = URL.createObjectURL(blob);
        downloadBlob(blobUrl, invoiceFileName(invoice.invoiceNumber));
      } catch (pdfError) {
        console.error("Invoice PDF generation failed:", pdfError);
        setCheckoutError(
          `Bill ${invoice.invoiceNumber} was saved, but the PDF could not be generated.`,
        );
      }

      setCompleted({
        invoice,
        saleId: data.saleId,
        blobUrl,
        warnings: data.warnings ?? [],
      });

      setItems([]);
      setDiscountInput("");
      setCustomerName("");
      setCustomerPhone("");
      setCustomerNote("");
      setPaymentMethod("cash");
      invoiceNumberRef.current = null;
    } catch (error) {
      setCheckoutError(
        error instanceof Error ? error.message : "Checkout failed. Try again.",
      );
    } finally {
      setSaving(false);
    }
  }, [
    items,
    customerName,
    customerPhone,
    customerNote,
    paymentMethod,
    totals,
  ]);

  const startNewBill = useCallback(() => {
    setCompleted((previous) => {
      if (previous?.blobUrl) URL.revokeObjectURL(previous.blobUrl);
      return null;
    });
    setCheckoutError(null);
    setNotice(null);
  }, []);

  const handleShareBill = useCallback(async () => {
    if (!completed?.blobUrl) return;
    try {
      const blob = await (await fetch(completed.blobUrl)).blob();
      const file = new File(
        [blob],
        invoiceFileName(completed.invoice.invoiceNumber),
        { type: "application/pdf" },
      );
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `Bill ${completed.invoice.invoiceNumber}`,
          text: buildBillMessage(completed.invoice),
        });
      } else {
        downloadBlob(completed.blobUrl, file.name);
        setNotice({
          kind: "info",
          text: "Sharing files isn’t available here, so the PDF was downloaded instead.",
        });
      }
    } catch {
      // User dismissed the share sheet — nothing to do.
    }
  }, [completed]);

  const whatsappHref = completed
    ? whatsappBillLink(
        completed.invoice.customerPhone,
        buildBillMessage(completed.invoice),
      )
    : null;

  /* ---------------------------------- view --------------------------------- */

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6">
      {scanner !== null && (
        <BarcodeScanner
          open
          mode={scanner}
          onClose={() => setScanner(null)}
          onDetect={handleScanDetect}
        />
      )}
      <header className="mb-5">
        <h1 className="text-xl font-semibold text-gray-900">Point of Sale</h1>
        <p className="mt-1 text-sm text-gray-500">
          Scan a barcode or search by SKU, bill the products, then send the bill
          to the customer as a PDF.
        </p>
      </header>

      {notice && (
        <div
          role="status"
          className={`mb-4 rounded-lg px-3 py-2 text-sm ${
            notice.kind === "error"
              ? "bg-red-50 text-red-700"
              : "bg-blue-50 text-blue-700"
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
        {/* left: search + stock check */}
        <div className="space-y-4">
          <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <label
              htmlFor="pos-search"
              className="block text-xs font-medium text-gray-600"
            >
              Search by barcode, SKU, style code or name
            </label>
            <div className="mt-1 flex gap-2">
              <input
                id="pos-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    if (results.length > 0) {
                      addProduct(results[0]);
                      setQuery("");
                    } else if (query.trim()) {
                      void handleScanDetect(query.trim());
                    }
                  }
                }}
                placeholder="Scan or type to search…"
                autoComplete="off"
                className="min-w-0 flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              <button
                type="button"
                onClick={() => setScanner("add")}
                className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                Scan
              </button>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setScanner("check")}
                className="rounded-md border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                📷 Scan &amp; check availability
              </button>
              <span className="text-xs text-gray-400">
                Stock is checked live against inventory.
              </span>
            </div>

            {searchError && (
              <p className="mt-3 text-xs text-red-600">{searchError}</p>
            )}

            {searching && (
              <p className="mt-3 text-xs text-gray-400">Searching…</p>
            )}

            {!searching && results.length > 0 && (
              <ul className="mt-3 divide-y divide-gray-100 border-t border-gray-100">
                {results.map((product) => (
                  <li
                    key={product.sku}
                    className="flex items-center justify-between gap-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-gray-900">
                        {product.name}
                      </p>
                      <p className="truncate text-xs text-gray-500">
                        {[product.sku, product.size, product.color, product.barcode]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <div className="text-right">
                        <p className="text-sm font-medium text-gray-900">
                          {product.price === null ? "—" : formatMoney(product.price)}
                        </p>
                        <p
                          className={`text-xs ${
                            product.lowStock ? "text-red-600" : "text-gray-500"
                          }`}
                        >
                          {stockLabel(product)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          addProduct(product);
                          setQuery("");
                        }}
                        className="rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                      >
                        Add
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {!searching &&
              query.trim().length >= 2 &&
              results.length === 0 &&
              !searchError && (
                <p className="mt-3 text-xs text-gray-500">
                  No products match “{query.trim()}”.
                </p>
              )}
          </section>

          {lookup && (
            <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-gray-900">
                  Availability check
                </h2>
                <button
                  type="button"
                  onClick={() => setLookup(null)}
                  className="rounded px-2 py-1 text-sm text-gray-500 hover:bg-gray-100"
                  aria-label="Dismiss availability check"
                >
                  ✕
                </button>
              </div>

              <p className="mt-1 font-mono text-xs text-gray-500">{lookup.code}</p>

              {lookup.loading && (
                <p className="mt-4 text-sm text-gray-500">Checking stock…</p>
              )}

              {lookup.error && (
                <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
                  {lookup.error}
                </p>
              )}

              {lookup.product && (
                <div className="mt-3">
                  <p className="text-base font-semibold text-gray-900">
                    {lookup.product.name}
                  </p>
                  <p className="text-xs text-gray-500">
                    {[lookup.product.sku, lookup.product.size, lookup.product.color]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>

                  <div className="mt-3 flex items-end gap-2">
                    <span
                      className={`text-4xl font-bold tabular-nums ${
                        lookup.product.lowStock ? "text-red-600" : "text-gray-900"
                      }`}
                    >
                      {lookup.product.stockQty}
                    </span>
                    <span className="pb-1.5 text-sm text-gray-500">in stock</span>
                  </div>

                  {lookup.product.lowStock && (
                    <p className="mt-2 rounded-md bg-red-50 px-3 py-1.5 text-xs text-red-700">
                      Low stock — reorder soon.
                    </p>
                  )}

                  <div className="mt-3 flex items-center justify-between gap-3">
                    <span className="text-sm text-gray-700">
                      {lookup.product.price === null
                        ? "No price set"
                        : formatMoney(lookup.product.price)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        addProduct(lookup.product as PosProduct);
                        setLookup(null);
                      }}
                      className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                    >
                      Add to bill
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>

        {/* right: the bill */}
        <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          {completed && (
            <section className="rounded-xl border border-green-200 bg-green-50 p-4 shadow-sm">
              <h2 className="text-sm font-semibold text-green-900">
                Bill {completed.invoice.invoiceNumber} saved
              </h2>
              <p className="mt-1 text-xs text-green-800">
                {formatMoney(completed.invoice.total)} ·{" "}
                {completed.invoice.lines.length} item
                {completed.invoice.lines.length === 1 ? "" : "s"} ·{" "}
                {(completed.invoice.paymentMethod ?? "cash").toUpperCase()}
              </p>

              {completed.warnings.length > 0 && (
                <ul className="mt-2 list-disc pl-4 text-xs text-amber-800">
                  {completed.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              )}

              <div className="mt-3 flex flex-wrap gap-2">
                {completed.blobUrl && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        downloadBlob(
                          completed.blobUrl,
                          invoiceFileName(completed.invoice.invoiceNumber),
                        )
                      }
                      className="rounded-md bg-green-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-green-800"
                    >
                      Download PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleShareBill()}
                      className="rounded-md border border-green-300 bg-white px-3 py-1.5 text-xs font-medium text-green-800 hover:bg-green-100"
                    >
                      Share PDF
                    </button>
                  </>
                )}
                {whatsappHref && (
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-md border border-green-300 bg-white px-3 py-1.5 text-xs font-medium text-green-800 hover:bg-green-100"
                  >
                    WhatsApp summary
                  </a>
                )}
                <button
                  type="button"
                  onClick={startNewBill}
                  className="rounded-md px-3 py-1.5 text-xs font-medium text-green-900 underline-offset-2 hover:underline"
                >
                  New bill
                </button>
              </div>
            </section>
          )}

          <section className="rounded-xl border border-gray-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
              <h2 className="text-sm font-semibold text-gray-900">Current bill</h2>
              {items.length > 0 && (
                <button
                  type="button"
                  onClick={clearBill}
                  className="text-xs text-gray-500 hover:text-red-600"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="px-4">
              {items.length === 0 ? (
                <p className="py-8 text-center text-sm text-gray-500">
                  Scan a barcode or search above to start a bill.
                </p>
              ) : (
                <ul>
                  {items.map((item) => (
                    <li
                      key={item.key}
                      className="border-b border-gray-100 py-3 last:border-b-0"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-gray-900">
                            {item.name}
                          </p>
                          <p className="truncate text-xs text-gray-500">
                            {[item.sku, item.size, item.color].filter(Boolean).join(" · ")}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(item.key)}
                          className="rounded px-1.5 py-0.5 text-xs text-gray-400 hover:bg-gray-100 hover:text-red-600"
                          aria-label={`Remove ${item.name}`}
                        >
                          ✕
                        </button>
                      </div>

                      <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <label
                            htmlFor={`price-${item.key}`}
                            className="text-xs text-gray-500"
                          >
                            ₹
                          </label>
                          <input
                            id={`price-${item.key}`}
                            type="number"
                            min="0"
                            step="0.01"
                            inputMode="decimal"
                            value={item.unitPrice === 0 ? "" : item.unitPrice}
                            onChange={(event) =>
                              updatePrice(item.key, Number(event.target.value))
                            }
                            className="w-24 rounded border border-gray-300 px-2 py-1 text-sm text-gray-900 focus:border-blue-500 focus:outline-none"
                            aria-label={`Unit price for ${item.name}`}
                          />
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => changeQty(item.key, -1)}
                            className="h-7 w-7 rounded border border-gray-300 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-40"
                            disabled={item.qty <= 1}
                            aria-label={`Decrease quantity of ${item.name}`}
                          >
                            −
                          </button>
                          <span className="w-7 text-center text-sm tabular-nums text-gray-900">
                            {item.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => changeQty(item.key, 1)}
                            disabled={
                              item.stockQty !== null && item.qty >= item.stockQty
                            }
                            className="h-7 w-7 rounded border border-gray-300 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-40"
                            aria-label={`Increase quantity of ${item.name}`}
                          >
                            +
                          </button>
                        </div>

                        <span className="w-24 text-right text-sm font-medium text-gray-900">
                          {formatMoney(lineTotal(item.unitPrice, item.qty))}
                        </span>
                      </div>

                      {item.stockQty !== null && item.qty >= item.stockQty && (
                        <p className="mt-1 text-xs text-amber-700">
                          Only {item.stockQty} in stock.
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="border-t border-gray-100 px-4 py-3 text-sm">
              <div className="flex justify-between text-gray-600">
                <span>Subtotal</span>
                <span>{formatMoney(totals.subtotal)}</span>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <label htmlFor="pos-discount" className="text-gray-600">
                  Discount
                </label>
                <input
                  id="pos-discount"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={discountInput}
                  onChange={(event) => setDiscountInput(event.target.value)}
                  placeholder="0.00"
                  className="w-28 rounded border border-gray-300 px-2 py-1 text-right text-sm text-gray-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div className="mt-2 flex justify-between text-xs text-gray-500">
                <span>GST (included)</span>
                <span>{formatMoney(totals.taxAmount)}</span>
              </div>
              <div className="mt-2 flex justify-between border-t border-gray-100 pt-2 text-base font-semibold text-gray-900">
                <span>Total</span>
                <span>{formatMoney(totals.total)}</span>
              </div>
            </div>

            <div className="border-t border-gray-100 px-4 py-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="pos-customer-name"
                    className="block text-xs font-medium text-gray-600"
                  >
                    Customer name
                  </label>
                  <input
                    id="pos-customer-name"
                    value={customerName}
                    onChange={(event) => setCustomerName(event.target.value)}
                    className="mt-1 w-full rounded border border-gray-300 px-2 py-1.5 text-sm text-gray-900 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="pos-customer-phone"
                    className="block text-xs font-medium text-gray-600"
                  >
                    Phone
                  </label>
                  <input
                    id="pos-customer-phone"
                    value={customerPhone}
                    onChange={(event) => setCustomerPhone(event.target.value)}
                    inputMode="tel"
                    className="mt-1 w-full rounded border border-gray-300 px-2 py-1.5 text-sm text-gray-900 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <label
                htmlFor="pos-customer-note"
                className="mt-2 block text-xs font-medium text-gray-600"
              >
                Note (optional)
              </label>
              <input
                id="pos-customer-note"
                value={customerNote}
                onChange={(event) => setCustomerNote(event.target.value)}
                className="mt-1 w-full rounded border border-gray-300 px-2 py-1.5 text-sm text-gray-900 focus:border-blue-500 focus:outline-none"
              />

              <p className="mt-3 text-xs font-medium text-gray-600">Payment</p>
              <div className="mt-1 grid grid-cols-4 gap-1">
                {PAYMENT_METHODS.map((method) => (
                  <button
                    key={method.value}
                    type="button"
                    onClick={() => setPaymentMethod(method.value)}
                    aria-pressed={paymentMethod === method.value}
                    className={`rounded-md border px-2 py-1.5 text-xs font-medium ${
                      paymentMethod === method.value
                        ? "border-blue-600 bg-blue-600 text-white"
                        : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    {method.label}
                  </button>
                ))}
              </div>

              {checkoutError && (
                <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
                  {checkoutError}
                </p>
              )}

              <button
                type="button"
                onClick={() => void handleCheckout()}
                disabled={saving || items.length === 0}
                className="mt-3 w-full rounded-md bg-gray-900 px-3 py-2.5 text-sm font-semibold text-white hover:bg-black disabled:cursor-not-allowed disabled:opacity-40"
              >
                {saving
                  ? "Saving bill…"
                  : `Bill & save · ${formatMoney(totals.total)}`}
              </button>
              <p className="mt-2 text-center text-xs text-gray-400">
                Saving records the sale, updates stock and opens the PDF bill.
              </p>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
