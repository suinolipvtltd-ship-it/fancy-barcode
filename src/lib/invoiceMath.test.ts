import { describe, expect, it } from "vitest";
import {
  allocateLineTaxes,
  amountInWords,
  splitIncludedGst,
  summariseTax,
} from "@/lib/invoiceMath";

describe("splitIncludedGst", () => {
  it("splits a GST-inclusive amount into taxable value and tax", () => {
    const split = splitIncludedGst(1050, 5);
    expect(split.taxable).toBe(1000);
    expect(split.tax).toBe(50);
    expect(split.cgst).toBe(25);
    expect(split.sgst).toBe(25);
  });

  it("charges no tax when the rate is missing or zero", () => {
    const split = splitIncludedGst(99, 0);
    expect(split).toEqual({ taxable: 99, tax: 0, cgst: 0, sgst: 0 });
  });
});

describe("allocateLineTaxes", () => {
  it("keeps every line's taxable value when there is no discount", () => {
    const [line] = allocateLineTaxes(
      [{ unitPrice: 1050, qty: 1, gstRate: 5 }],
      0,
    );
    expect(line.amount).toBe(1050);
    expect(line.taxable).toBe(1000);
    expect(line.tax).toBe(50);
  });

  it("allocates the bill discount across lines without losing a paise", () => {
    const lines = allocateLineTaxes(
      [
        { unitPrice: 1000, qty: 1, gstRate: 18 },
        { unitPrice: 500, qty: 1, gstRate: 18 },
      ],
      150,
    );
    expect(lines.reduce((sum, line) => sum + line.discount, 0)).toBe(150);
    expect(lines[0].discount).toBe(100);
    expect(lines[1].discount).toBe(50);
    expect(lines[0].amount).toBe(900);
  });
});

describe("summariseTax", () => {
  it("groups lines by HSN and GST rate", () => {
    const rows = summariseTax([
      { hsn: "7240", rate: 5, taxable: 1000, tax: 50, cgst: 25, sgst: 25 },
      { hsn: "7240", rate: 5, taxable: 500, tax: 25, cgst: 13, sgst: 12 },
      { hsn: "-", rate: 0, taxable: 99, tax: 0, cgst: 0, sgst: 0 },
    ]);

    expect(rows).toHaveLength(2);
    const gstRow = rows.find((row) => row.hsn === "7240");
    const zeroRow = rows.find((row) => row.hsn === "-");
    expect(gstRow).toMatchObject({ rate: 5, taxable: 1500, totalTax: 75 });
    expect(zeroRow).toMatchObject({ rate: 0, totalTax: 0 });
  });
});

describe("amountInWords", () => {
  it("writes rupees and paise in Indian grouping", () => {
    expect(amountInWords(1313.1)).toBe(
      "INR One Thousand, Three Hundred And Thirteen Rupees And Ten Paise Only.",
    );
  });

  it("handles whole amounts, lakhs and zero", () => {
    expect(amountInWords(2500)).toBe("INR Two Thousand, Five Hundred Rupees Only.");
    expect(amountInWords(125000)).toBe(
      "INR One Lakh, Twenty Five Thousand Rupees Only.",
    );
    expect(amountInWords(0)).toBe("INR Zero Rupees Only.");
  });
});
