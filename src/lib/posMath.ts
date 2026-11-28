import { SHOP } from "@/lib/constants";
import type { InvoiceData } from "@/lib/types";

/**
 * Pure helpers for the POS. Kept free of database/React imports so the same
 * maths runs in the browser (bill preview), in the invoice PDF, and in tests.
 *
 * Shop prices are treated as tax-inclusive: the GST shown on a bill is the
 * portion already contained in the line total, never added on top.
 */

export interface CartLineInput {
  unitPrice: number;
  qty: number;
  gstRate?: number | null;
}

export interface CartTotals {
  /** Sum of line totals before discount. */
  subtotal: number;
  /** Discount actually applied (never more than the subtotal). */
  discount: number;
  /** GST already included in `total`. */
  taxAmount: number;
  /** Amount payable: subtotal − discount. */
  total: number;
}

/** Rounds to paise, avoiding 0.1 + 0.2 style drift. */
export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Unit price × quantity, clamped at zero. */
export function lineTotal(unitPrice: number, qty: number): number {
  const price = Number.isFinite(unitPrice) ? Math.max(unitPrice, 0) : 0;
  const quantity = Number.isFinite(qty) ? Math.max(qty, 0) : 0;
  return roundMoney(price * quantity);
}

/** GST component contained in a tax-inclusive amount, e.g. 105 @ 5% → 5. */
export function taxIncluded(amount: number, rate: number | null | undefined): number {
  if (!rate || !Number.isFinite(rate) || rate <= 0) return 0;
  return roundMoney((amount * rate) / (100 + rate));
}

/**
 * Subtotal, discount, included GST and payable total. The discount is capped
 * at the subtotal, and the GST portion is scaled proportionally so a discount
 * does not leave the tax figure larger than the amount actually charged.
 */
export function computeTotals(
  lines: CartLineInput[],
  discountInput: number,
): CartTotals {
  const subtotal = roundMoney(
    lines.reduce((sum, line) => sum + lineTotal(line.unitPrice, line.qty), 0),
  );

  const requested = Number.isFinite(discountInput) ? roundMoney(discountInput) : 0;
  const discount = Math.min(Math.max(requested, 0), subtotal);

  const grossTax = roundMoney(
    lines.reduce(
      (sum, line) =>
        sum + taxIncluded(lineTotal(line.unitPrice, line.qty), line.gstRate),
      0,
    ),
  );
  const ratio = subtotal > 0 ? (subtotal - discount) / subtotal : 0;

  return {
    subtotal,
    discount,
    taxAmount: roundMoney(grossTax * ratio),
    total: roundMoney(subtotal - discount),
  };
}

/** "₹1,234.50" for the web UI. */
export function formatMoney(value: number): string {
  const amount = Number.isFinite(value) ? value : 0;
  return `₹${amount.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * "Rs. 1,234.50" for the PDF. The built-in Helvetica font used by react-pdf
 * has no rupee glyph, so PDFs use the ASCII prefix.
 */
export function formatPdfMoney(value: number): string {
  const amount = Number.isFinite(value) ? value : 0;
  return `Rs. ${amount.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Human-readable, unique-enough bill number: `POS-20261121-153012-A1B2`.
 * Used both as the on-screen bill number and as `sales.external_id`, which is
 * what makes re-submits idempotent.
 */
export function buildInvoiceNumber(date: Date, suffix: string): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const day = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  const tail =
    suffix.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 6) || "BILL";
  return `POS-${day}-${time}-${tail}`;
}

/** File name offered when downloading/sharing the bill PDF. */
export function invoiceFileName(invoiceNumber: string): string {
  return `${invoiceNumber}.pdf`;
}

/** Short WhatsApp-style summary of a bill. */
export function buildBillMessage(invoice: InvoiceData): string {
  const lines = invoice.lines.map((line) => {
    const size = line.size ? ` (${line.size})` : "";
    return `• ${line.name}${size} × ${line.qty} — ${formatPdfMoney(
      line.unitPrice * line.qty,
    )}`;
  });

  const message = [
    `${SHOP.name} — Bill ${invoice.invoiceNumber}`,
    ...lines,
    `Total: ${formatPdfMoney(invoice.total)}`,
    "Thank you for shopping with us!",
  ];

  if (invoice.customerName) message.unshift(`Hi ${invoice.customerName},`);
  return message.join("\n");
}

/**
 * `https://wa.me/...` link for a phone number, or null when there is no
 * usable number. A bare 10-digit Indian number gets the 91 prefix.
 */
export function whatsappBillLink(
  phone: string | null | undefined,
  message: string,
): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  const number = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}
