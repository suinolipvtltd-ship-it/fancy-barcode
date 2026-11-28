import { describe, expect, it } from "vitest";
import {
  buildBillMessage,
  buildInvoiceNumber,
  computeTotals,
  formatPdfMoney,
  invoiceFileName,
  lineTotal,
  taxIncluded,
  whatsappBillLink,
} from "@/lib/posMath";
import type { InvoiceData } from "@/lib/types";

describe("POS totals", () => {
  it("sums lines and applies a discount", () => {
    const totals = computeTotals(
      [
        { unitPrice: 2255, qty: 1, gstRate: 5 },
        { unitPrice: 100, qty: 2, gstRate: null },
      ],
      55,
    );

    expect(totals.subtotal).toBe(2455);
    expect(totals.discount).toBe(55);
    expect(totals.total).toBe(2400);
  });

  it("never discounts below zero", () => {
    const totals = computeTotals([{ unitPrice: 500, qty: 1 }], 999);
    expect(totals.discount).toBe(500);
    expect(totals.total).toBe(0);
  });

  it("ignores a negative discount", () => {
    const totals = computeTotals([{ unitPrice: 500, qty: 1 }], -20);
    expect(totals.discount).toBe(0);
    expect(totals.total).toBe(500);
  });

  it("reports GST contained in tax-inclusive prices", () => {
    // 1050 at 5% inclusive contains 50 of GST.
    expect(taxIncluded(1050, 5)).toBe(50);
    const totals = computeTotals([{ unitPrice: 1050, qty: 1, gstRate: 5 }], 0);
    expect(totals.taxAmount).toBe(50);
    expect(totals.total).toBe(1050);
  });

  it("scales the included GST when a discount is applied", () => {
    const totals = computeTotals([{ unitPrice: 1050, qty: 2, gstRate: 5 }], 105);
    // Subtotal 2100 contains 100 GST; a 5% discount leaves 95.
    expect(totals.taxAmount).toBeCloseTo(95, 2);
  });

  it("rounds line totals to paise", () => {
    expect(lineTotal(99.99, 3)).toBe(299.97);
    expect(lineTotal(0.1 + 0.2, 1)).toBe(0.3);
  });

  it("treats missing or invalid values as zero", () => {
    expect(lineTotal(Number.NaN, 2)).toBe(0);
    expect(lineTotal(100, Number.NaN)).toBe(0);
    expect(taxIncluded(100, null)).toBe(0);
  });
});

describe("invoice helpers", () => {
  it("builds a POS bill number from the date and suffix", () => {
    const number = buildInvoiceNumber(new Date(2026, 10, 21, 15, 30, 12), "a1-b2!");
    expect(number).toBe("POS-20261121-153012-A1B2");
  });

  it("falls back to BILL when the suffix is empty", () => {
    expect(buildInvoiceNumber(new Date(2026, 0, 2, 3, 4, 5), "")).toBe(
      "POS-20260102-030405-BILL",
    );
  });

  it("names the PDF after the bill number", () => {
    expect(invoiceFileName("POS-1")).toBe("POS-1.pdf");
  });

  it("formats money for the PDF without a rupee glyph", () => {
    expect(formatPdfMoney(1234.5)).toBe("Rs. 1,234.50");
  });
});

describe("sharing", () => {
  const invoice: InvoiceData = {
    invoiceNumber: "POS-20261121-153012-A1B2",
    date: "2026-11-21T10:00:00.000Z",
    customerName: "Asha Rao",
    customerPhone: "9876543210",
    lines: [
      { name: "Lemon green frock", sku: "LPF439L_1Y", size: "1 Y", color: null, qty: 2, unitPrice: 2255, gstRate: 5 },
    ],
    subtotal: 4510,
    discount: 0,
    taxAmount: 214.76,
    total: 4510,
    paymentMethod: "upi",
  };

  it("includes the total and items in the bill message", () => {
    const message = buildBillMessage(invoice);
    expect(message).toContain("POS-20261121-153012-A1B2");
    expect(message).toContain("Lemon green frock (1 Y) × 2");
    expect(message).toContain("Rs. 4,510.00");
    expect(message).toContain("Hi Asha Rao");
  });

  it("prefixes a 10-digit Indian number with 91", () => {
    const link = whatsappBillLink("98765 43210", "hello");
    expect(link).toBe("https://wa.me/919876543210?text=hello");
  });

  it("keeps an already-prefixed number as-is", () => {
    const link = whatsappBillLink("919876543210", "hi");
    expect(link).toBe("https://wa.me/919876543210?text=hi");
  });

  it("returns null without a usable phone number", () => {
    expect(whatsappBillLink(null, "hi")).toBeNull();
    expect(whatsappBillLink("123", "hi")).toBeNull();
  });
});
