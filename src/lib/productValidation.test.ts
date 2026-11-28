import { describe, expect, it } from "vitest";
import { parseProductInput } from "@/lib/productValidation";

describe("parseProductInput", () => {
  it("accepts a minimal product and defaults the barcode to the SKU", () => {
    const parsed = parseProductInput({ sku: "lpf1", name: "Lemon frock" });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.value).toEqual({
      sku: "LPF1",
      barcode: "LPF1",
      productCode: null,
      name: "Lemon frock",
      size: null,
      color: null,
      price: null,
      gstRate: null,
      stockQty: 0,
      lowStockThreshold: 3,
    });
  });

  it("coerces numeric strings and keeps explicit fields", () => {
    const parsed = parseProductInput({
      sku: "lpf498b_2y",
      name: "Beige frock",
      barcode: "8901234567890",
      productCode: "lpf498b",
      size: "2 Y",
      price: "2615",
      gstRate: "18",
      stockQty: "4",
      lowStockThreshold: "2",
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.value.sku).toBe("LPF498B_2Y");
    expect(parsed.value.barcode).toBe("8901234567890");
    expect(parsed.value.productCode).toBe("LPF498B");
    expect(parsed.value.price).toBe(2615);
    expect(parsed.value.gstRate).toBe(18);
    expect(parsed.value.stockQty).toBe(4);
    expect(parsed.value.lowStockThreshold).toBe(2);
  });

  it("requires a SKU and a name", () => {
    expect(parseProductInput({ name: "No SKU" }).ok).toBe(false);
    expect(parseProductInput({ sku: "ABC-1" }).ok).toBe(false);
  });

  it("rejects a SKU with characters that cannot be scanned", () => {
    const parsed = parseProductInput({ sku: "BAD SKU!", name: "Test" });
    expect(parsed.ok).toBe(false);
  });

  it("rejects negative prices and out-of-range GST", () => {
    expect(
      parseProductInput({ sku: "A-1", name: "Test", price: -5 }).ok,
    ).toBe(false);
    expect(
      parseProductInput({ sku: "A-1", name: "Test", gstRate: 150 }).ok,
    ).toBe(false);
  });

  it("rejects negative stock", () => {
    expect(
      parseProductInput({ sku: "A-1", name: "Test", stockQty: -1 }).ok,
    ).toBe(false);
  });

  it("uses the URL SKU for PATCH, ignoring a conflicting body sku", () => {
    const parsed = parseProductInput(
      { sku: "something-else", name: "Edited" },
      { skuOverride: "lpf-1" },
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.sku).toBe("LPF-1");
  });

  it("rejects bodies that are not objects", () => {
    expect(parseProductInput(null).ok).toBe(false);
    expect(parseProductInput([]).ok).toBe(false);
    expect(parseProductInput("product").ok).toBe(false);
  });
});
