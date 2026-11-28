import { describe, expect, it } from "vitest";
import { toPosProduct, type PosProductRow } from "@/lib/pos";

describe("toPosProduct", () => {
  it("maps numeric columns returned as strings by Neon", () => {
    const row: PosProductRow = {
      sku: "LPF439L_1Y",
      barcode: "LPF439L_1Y",
      product_code: "LPF439LG",
      name: "Lemon green frock with Sleeves",
      size: "1 Y",
      color: "Green",
      price: "2255.00",
      gst_rate: "5.00",
      stock_qty: "4",
      low_stock_threshold: "3",
    };

    expect(toPosProduct(row)).toEqual({
      sku: "LPF439L_1Y",
      barcode: "LPF439L_1Y",
      productCode: "LPF439LG",
      name: "Lemon green frock with Sleeves",
      size: "1 Y",
      color: "Green",
      price: 2255,
      gstRate: 5,
      stockQty: 4,
      lowStockThreshold: 3,
      lowStock: false,
    });
  });

  it("handles a product without a price, barcode or size", () => {
    const product = toPosProduct({
      sku: "TEST-1",
      barcode: null,
      product_code: null,
      name: "Test product",
      size: null,
      color: null,
      price: null,
      gst_rate: null,
      stock_qty: 0,
      low_stock_threshold: 3,
    });

    expect(product.price).toBeNull();
    expect(product.gstRate).toBeNull();
    expect(product.barcode).toBeNull();
    expect(product.lowStock).toBe(true);
  });
});
