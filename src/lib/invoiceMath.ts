import { roundMoney } from "@/lib/posMath";

/**
 * Pure helpers used by the tax-invoice PDF: tax split, per-line discount
 * allocation, HSN-wise tax summary and the amount-in-words line.
 *
 * Prices in the POS are GST-inclusive, so a line's taxable value and tax are
 * derived from the discounted amount rather than added on top.
 */

export interface LineTax {
  /** Amount actually charged for the line, after its share of the discount. */
  amount: number;
  /** Discount applied to this line. */
  discount: number;
  /** Taxable value (amount minus the included GST). */
  taxable: number;
  /** GST contained in `amount`. */
  tax: number;
  /** Central GST share (half of `tax` for intra-state sales). */
  cgst: number;
  /** State GST share (half of `tax` for intra-state sales). */
  sgst: number;
}

/** Splits a GST-inclusive amount at `rate` percent into taxable + tax. */
export function splitIncludedGst(
  amount: number,
  rate: number | null | undefined,
): { taxable: number; tax: number; cgst: number; sgst: number } {
  const gross = Number.isFinite(amount) ? Math.max(amount, 0) : 0;
  const safeRate = Number.isFinite(rate) && (rate ?? 0) > 0 ? (rate as number) : 0;

  if (safeRate === 0) {
    return { taxable: roundMoney(gross), tax: 0, cgst: 0, sgst: 0 };
  }

  const taxable = roundMoney((gross * 100) / (100 + safeRate));
  const tax = roundMoney(gross - taxable);
  const cgst = roundMoney(tax / 2);
  const sgst = roundMoney(tax - cgst);
  return { taxable, tax, cgst, sgst };
}

export interface LineInput {
  /** GST-inclusive unit price. */
  unitPrice: number;
  qty: number;
  gstRate?: number | null;
}

/**
 * Allocates the bill-level discount across lines (proportional to each line's
 * gross amount) and returns the tax breakdown for every line.
 */
export function allocateLineTaxes(
  lines: LineInput[],
  billDiscount: number,
): LineTax[] {
  const grosses = lines.map((line) => roundMoney(line.unitPrice * line.qty));
  const grossTotal = roundMoney(grosses.reduce((sum, value) => sum + value, 0));
  const discountTotal = Math.min(
    Math.max(Number.isFinite(billDiscount) ? billDiscount : 0, 0),
    grossTotal,
  );

  let allocated = 0;

  return lines.map((line, index) => {
    const gross = grosses[index];
    const isLast = index === lines.length - 1;

    // Give the last line whatever is left so the allocated discounts add up
    // exactly to the bill discount (no rounding drift).
    const discount = isLast
      ? roundMoney(discountTotal - allocated)
      : roundMoney(grossTotal > 0 ? (gross * discountTotal) / grossTotal : 0);
    allocated = roundMoney(allocated + discount);

    const amount = roundMoney(gross - discount);
    const { taxable, tax, cgst, sgst } = splitIncludedGst(amount, line.gstRate);

    return { amount, discount, taxable, tax, cgst, sgst };
  });
}

export interface TaxSummaryRow {
  hsn: string;
  rate: number;
  taxable: number;
  cgst: number;
  sgst: number;
  totalTax: number;
}

export interface TaxSummaryInput {
  hsn?: string | null;
  rate: number;
  taxable: number;
  tax: number;
  cgst: number;
  sgst: number;
}

/** Groups line taxes by HSN + rate for the bottom breakdown table. */
export function summariseTax(lines: TaxSummaryInput[]): TaxSummaryRow[] {
  const rows = new Map<string, TaxSummaryRow>();

  for (const line of lines) {
    const rate = Number.isFinite(line.rate) ? line.rate : 0;
    const hsn = line.hsn?.trim() || "-";
    const key = `${hsn}|${rate}`;
    const existing = rows.get(key);

    if (existing) {
      existing.taxable = roundMoney(existing.taxable + line.taxable);
      existing.cgst = roundMoney(existing.cgst + line.cgst);
      existing.sgst = roundMoney(existing.sgst + line.sgst);
      existing.totalTax = roundMoney(existing.totalTax + line.tax);
    } else {
      rows.set(key, {
        hsn,
        rate,
        taxable: line.taxable,
        cgst: line.cgst,
        sgst: line.sgst,
        totalTax: line.tax,
      });
    }
  }

  return [...rows.values()].sort((a, b) => a.rate - b.rate);
}

/* -------------------------------------------------------------------------- */
/* Amount in words                                                            */
/* -------------------------------------------------------------------------- */

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];

const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

function twoDigits(value: number): string {
  if (value < 20) return ONES[value];
  const tens = Math.floor(value / 10);
  const ones = value % 10;
  return `${TENS[tens]}${ones ? ` ${ONES[ones]}` : ""}`;
}

function threeDigits(value: number): string {
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  const parts: string[] = [];

  if (hundreds > 0) parts.push(`${ONES[hundreds]} Hundred`);
  if (rest > 0) parts.push(twoDigits(rest));

  return parts.join(" And ");
}

/** 1313.1 → "One Thousand, Three Hundred And Thirteen". */
function rupeesInWords(rupees: number): string {
  if (rupees === 0) return "Zero";

  const parts: string[] = [];
  let remaining = Math.floor(rupees);

  const crore = Math.floor(remaining / 10_000_000);
  remaining %= 10_000_000;
  const lakh = Math.floor(remaining / 100_000);
  remaining %= 100_000;
  const thousand = Math.floor(remaining / 1_000);
  remaining %= 1_000;

  if (crore > 0) parts.push(`${threeDigits(crore)} Crore`);
  if (lakh > 0) parts.push(`${threeDigits(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${threeDigits(thousand)} Thousand`);
  if (remaining > 0) parts.push(threeDigits(remaining));

  return parts.join(", ");
}

/**
 * "INR One Thousand, Three Hundred And Thirteen Rupees And Ten Paise Only."
 * Matches the wording used on the reference invoice.
 */
export function amountInWords(value: number): string {
  const amount = Number.isFinite(value) ? Math.abs(value) : 0;
  let rupees = Math.floor(amount + 1e-9);
  let paise = Math.round((amount - rupees) * 100);

  // 0.999 rounds to 100 paise — carry it into the rupee count.
  if (paise >= 100) {
    rupees += 1;
    paise = 0;
  }

  let text = `INR ${rupeesInWords(rupees)} ${rupees === 1 ? "Rupee" : "Rupees"}`;
  if (paise > 0) text += ` And ${twoDigits(paise)} Paise`;
  return `${text} Only.`;
}
