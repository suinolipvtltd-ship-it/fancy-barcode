import { describe, expect, it } from "vitest";
import {
  parseProductRows,
  productsToCsv,
  type ProductCsvRow,
} from "@/lib/productSheet";

const HEADERS = [
  "Product Code",
  "Name",
  "Sku Id",
  "Selling Price",
  "MRP",
  "Quantity",
  "Size",
  "Barcode",
  "GST %",
];

function row(values: Partial<Record<(typeof HEADERS)[number], string>>) {
  const out: Record<string, string> = {};
  for (const header of HEADERS) out[header] = values[header] ?? "";
  return out;
}

describe("parseProductRows", () => {
  it("prefers Sku Id over Product Code and maps the sample sheet", () => {
    const result = parseProductRows([
      row({
        "Product Code": "LPF498B",
        Name: "Beige (Butter) Frock with Flower on Chest",
        "Sku Id": "LPF498B_2Y",
        "Selling Price": "2615",
        "Quantity": "1",
        Size: "2 Y",
        "GST %": "18",
      }),
    ]);

    expect(result.errors).toEqual([]);
    expect(result.products).toHaveLength(1);
    expect(result.products[0]).toMatchObject({
      sku: "LPF498B_2Y",
      barcode: "LPF498B_2Y",
      productCode: "LPF498B",
      name: "Beige (Butter) Frock with Flower on Chest",
      size: "2 Y",
      price: 2615,
      gstRate: 18,
      stockQty: 1,
    });
  });

  it("uses a Barcode column when present", () => {
    const result = parseProductRows([
      row({ "Sku Id": "X-1", Name: "Thing", Barcode: "8901234567890" }),
    ]);
    expect(result.products[0].barcode).toBe("8901234567890");
    expect(result.products[0].sku).toBe("X-1");
  });

  it("reads either Colour or Color as the second variant axis", () => {
    const result = parseProductRows([
      { "Sku Id": "X-1", Name: "Thing", Size: "2Y", Colour: "Green" },
      { "Sku Id": "X-2", Name: "Thing", Size: "2Y", Color: "Beige" },
    ]);
    expect(result.products.map((product) => product.color)).toEqual(["Green", "Beige"]);
  });

  it("converts a fractional GST value to a percentage", () => {
    const result = parseProductRows([
      row({ "Sku Id": "X-1", Name: "Thing", "GST %": "0.05" }),
    ]);
    expect(result.products[0].gstRate).toBe(5);
  });

  it("skips blank rows without reporting an error", () => {
    const result = parseProductRows([row({}), row({ Name: "No SKU" })]);
    expect(result.products).toHaveLength(0);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain("missing SKU");
  });

  it("keeps the last of two rows with the same SKU and warns", () => {
    const result = parseProductRows([
      row({ "Sku Id": "X-1", Name: "First", "Selling Price": "100" }),
      row({ "Sku Id": "X-1", Name: "Second", "Selling Price": "120" }),
    ]);

    expect(result.products).toHaveLength(1);
    expect(result.products[0].name).toBe("Second");
    expect(result.products[0].price).toBe(120);
    expect(result.warnings[0]).toContain("later row wins");
  });

  it("reads low-stock thresholds when the sheet has them", () => {
    const result = parseProductRows([
      { "Sku Id": "X-1", Name: "Thing", "Low Stock Threshold": "5" },
    ]);
    expect(result.products[0].lowStockThreshold).toBe(5);
  });
});

describe("productsToCsv", () => {
  const rows: ProductCsvRow[] = [
    {
      sku: "LPF498B_2Y",
      name: 'Beige frock, "special"',
      barcode: "LPF498B_2Y",
      productCode: "LPF498B",
      size: "2 Y",
      color: "Beige",
      price: 2615,
      gstRate: 18,
      stockQty: 1,
      lowStockThreshold: 3,
    },
  ];

  it("uses import-compatible headers", () => {
    const csv = productsToCsv(rows);
    expect(csv.split("\n")[0]).toBe(
      "Sku Id,Name,Barcode,Product Code,Size,Colour,Selling Price,GST %,Quantity,Low Stock Threshold",
    );
  });

  it("escapes commas and quotes", () => {
    const csv = productsToCsv(rows);
    expect(csv).toContain('"Beige frock, ""special"""');
  });

  it("leaves optional values blank", () => {
    const csv = productsToCsv([
      {
        sku: "X-1",
        name: "Thing",
        barcode: null,
        productCode: null,
        size: null,
        color: null,
        price: null,
        gstRate: null,
        stockQty: 0,
        lowStockThreshold: 3,
      },
    ]);
    expect(csv.split("\n")[1]).toBe("X-1,Thing,,,,,,,0,3");
  });
});
