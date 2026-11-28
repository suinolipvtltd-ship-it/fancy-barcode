import React from "react";
import { Document, Page, StyleSheet, Text, View, pdf } from "@react-pdf/renderer";
import { INVOICE_BANK, INVOICE_COMPANY, INVOICE_POLICY } from "@/lib/constants";
import {
  allocateLineTaxes,
  amountInWords,
  summariseTax,
} from "@/lib/invoiceMath";
import type { InvoiceData } from "@/lib/types";

/**
 * POS tax invoice, rendered in the browser with react-pdf so the bill can be
 * downloaded or shared with the customer straight from the till.
 *
 * The layout mirrors the shop's printed GST invoice:
 *   TAX INVOICE header → seller + invoice meta → customer/place of supply →
 *   item table → totals + amount in words → HSN tax summary → UPI/bank +
 *   signature → return policy footer.
 *
 * Seller and bank details come from `INVOICE_COMPANY` / `INVOICE_BANK`; the
 * defaults are dummy placeholders to be replaced before real use.
 */

const BLUE = "#2f6db5";
const COPPER = "#b45309";
const BORDER = "#d1d5db";
const MUTED = "#6b7280";

const styles = StyleSheet.create({
  page: {
    paddingTop: 24,
    paddingHorizontal: 28,
    paddingBottom: 24,
    fontSize: 8,
    fontFamily: "Helvetica",
    color: "#111827",
  },

  /* Header ---------------------------------------------------------------- */
  topRow: { flexDirection: "row", justifyContent: "space-between" },
  taxInvoice: {
    fontSize: 15,
    fontFamily: "Helvetica-Bold",
    color: BLUE,
    letterSpacing: 2.5,
  },
  original: {
    fontSize: 6.5,
    color: MUTED,
    letterSpacing: 1.5,
    marginTop: 2,
  },
  brandWrap: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end" },
  brandMark: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 6,
  },
  brandMarkText: { color: "#ffffff", fontFamily: "Helvetica-Bold", fontSize: 9 },
  brandFancy: {
    fontSize: 16,
    fontFamily: "Times-Bold",
    color: BLUE,
    letterSpacing: 0.5,
    marginRight: 4,
  },
  brandFawn: {
    fontSize: 16,
    fontFamily: "Times-Bold",
    color: COPPER,
    letterSpacing: 0.5,
  },
  brandSub: { fontSize: 6, color: MUTED, letterSpacing: 2, marginTop: 1, textAlign: "right" },

  companyBlock: { marginTop: 8 },
  companyName: { fontSize: 10.5, fontFamily: "Helvetica-Bold" },
  companyLine: { fontSize: 7.2, color: "#374151", marginTop: 1.2 },
  invoiceMeta: { marginTop: 10, alignItems: "flex-end" },
  metaLine: { fontSize: 8, color: "#111827", marginTop: 2 },

  /* Customer -------------------------------------------------------------- */
  twoCol: { flexDirection: "row", marginTop: 12 },
  sectionTitle: {
    fontFamily: "Helvetica-Bold",
    fontSize: 7.5,
    color: "#374151",
    marginBottom: 2,
  },
  customerName: { fontFamily: "Helvetica-Bold", fontSize: 9 },
  small: { fontSize: 7.5, color: "#374151", marginTop: 1 },

  /* Item table ------------------------------------------------------------ */
  table: { marginTop: 10, borderTopWidth: 1, borderTopColor: BORDER },
  tr: {
    flexDirection: "row",
    alignItems: "flex-start",
    borderBottomWidth: 0.5,
    borderBottomColor: BORDER,
    paddingVertical: 4,
  },
  th: {
    flexDirection: "row",
    backgroundColor: "#f3f4f6",
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    paddingVertical: 3.5,
  },
  headCell: { fontFamily: "Helvetica-Bold", fontSize: 6.8, color: "#374151" },
  cell: { fontSize: 7.6 },
  itemName: { fontSize: 7.8 },
  itemMeta: { fontSize: 6.5, color: MUTED, marginTop: 1 },

  colNo: { width: 16, paddingLeft: 3 },
  colItem: { flex: 1, paddingHorizontal: 3 },
  colRate: { width: 54, textAlign: "right", paddingHorizontal: 2 },
  colDisc: { width: 52, textAlign: "right", paddingHorizontal: 2 },
  colQty: { width: 22, textAlign: "right", paddingHorizontal: 2 },
  colTaxable: { width: 54, textAlign: "right", paddingHorizontal: 2 },
  colTax: { width: 52, textAlign: "right", paddingHorizontal: 2 },
  colAmount: { width: 56, textAlign: "right", paddingHorizontal: 3 },

  /* Totals ---------------------------------------------------------------- */
  totalsWrap: { flexDirection: "row", justifyContent: "flex-end", marginTop: 6 },
  totalsBox: { width: 220 },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 1.8,
  },
  totalLabel: { fontSize: 8, color: "#374151" },
  totalValue: { fontSize: 8, color: "#111827" },
  grandRow: {
    borderTopWidth: 1,
    borderTopColor: "#111827",
    marginTop: 2,
    paddingTop: 3,
  },
  grandLabel: { fontFamily: "Helvetica-Bold", fontSize: 9.5 },
  grandValue: { fontFamily: "Helvetica-Bold", fontSize: 9.5 },

  summaryRow: { flexDirection: "row", marginTop: 8 },
  wordsRow: { flexDirection: "row", marginTop: 4 },
  wordsLabel: { fontSize: 7.6, color: "#374151" },
  wordsValue: { fontSize: 7.6, fontFamily: "Helvetica-Bold", flex: 1 },

  paidBanner: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 8,
    paddingVertical: 4,
    paddingHorizontal: 6,
    backgroundColor: "#ecfdf5",
    borderRadius: 3,
  },
  paidCheck: { fontSize: 10, color: "#15803d", fontFamily: "Helvetica-Bold", marginRight: 5 },
  paidLabel: { fontSize: 8.5, fontFamily: "Helvetica-Bold", color: "#15803d" },
  paidMeta: { fontSize: 7.5, color: "#374151", marginLeft: 8 },

  /* Tax summary ----------------------------------------------------------- */
  taxTable: { marginTop: 10, borderTopWidth: 1, borderTopColor: BORDER },
  taxHead: {
    flexDirection: "row",
    backgroundColor: "#f3f4f6",
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    paddingVertical: 3.5,
  },
  taxRow: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: BORDER,
    paddingVertical: 3.5,
  },
  taxTotalRow: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: "#111827",
    paddingVertical: 3.5,
  },
  tHsn: { width: 60, paddingLeft: 3 },
  tTaxable: { width: 84, textAlign: "right", paddingHorizontal: 2 },
  tRate: { width: 42, textAlign: "right", paddingHorizontal: 2 },
  tAmount: { width: 54, textAlign: "right", paddingHorizontal: 2 },
  tRate2: { width: 42, textAlign: "right", paddingHorizontal: 2 },
  tAmount2: { width: 54, textAlign: "right", paddingHorizontal: 2 },
  tTotal: { width: 56, textAlign: "right", paddingHorizontal: 3 },

  /* Footer ---------------------------------------------------------------- */
  bottomRow: { flexDirection: "row", marginTop: 12, alignItems: "flex-start" },
  upiCol: { width: 120 },
  qrBox: {
    width: 62,
    height: 62,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 3,
    backgroundColor: "#fafafa",
  },
  qrText: { fontSize: 7, color: MUTED, letterSpacing: 1 },
  bankCol: { flex: 1, paddingHorizontal: 14 },
  bankLine: { fontSize: 7.6, color: "#111827", marginTop: 1.5 },
  bankLabel: { fontFamily: "Helvetica-Bold" },
  signCol: { width: 150, alignItems: "center" },
  signFor: { fontSize: 7.6, fontFamily: "Helvetica-Bold", textAlign: "center" },
  signSpace: { height: 34 },
  signLine: { borderTopWidth: 0.7, borderTopColor: "#374151", width: 120, paddingTop: 2 },
  signLabel: { fontSize: 7.2, color: "#374151", textAlign: "center" },

  policy: {
    marginTop: 10,
    paddingTop: 6,
    borderTopWidth: 0.5,
    borderTopColor: BORDER,
    fontSize: 6.3,
    color: MUTED,
    lineHeight: 1.35,
  },
  pageLine: {
    marginTop: 5,
    textAlign: "center",
    fontSize: 6.3,
    color: MUTED,
  },
});

/** "1,234.50" — Indian digit grouping, two decimals. */
function fmt(value: number): string {
  const amount = Number.isFinite(value) ? value : 0;
  return amount.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** "Rs. 1,234.50" — Helvetica has no rupee glyph, so PDFs use the ASCII prefix. */
function money(value: number): string {
  return `Rs. ${fmt(value)}`;
}

function billDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function paidDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()}`;
}

function titleCase(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function InvoiceDocument({ invoice }: { invoice: InvoiceData }) {
  const taxes = allocateLineTaxes(
    invoice.lines.map((line) => ({
      unitPrice: line.unitPrice,
      qty: line.qty,
      gstRate: line.gstRate,
    })),
    invoice.discount,
  );

  const taxableTotal = taxes.reduce((sum, line) => sum + line.taxable, 0);
  const cgstTotal = taxes.reduce((sum, line) => sum + line.cgst, 0);
  const sgstTotal = taxes.reduce((sum, line) => sum + line.sgst, 0);
  const taxTotal = taxes.reduce((sum, line) => sum + line.tax, 0);
  const totalQty = invoice.lines.reduce((sum, line) => sum + line.qty, 0);

  const rates = [...new Set(invoice.lines.map((line) => line.gstRate ?? 0))];
  const singleRate = rates.length === 1 ? rates[0] : null;

  const summary = summariseTax(
    invoice.lines.map((line, index) => ({
      ...taxes[index],
      hsn: line.hsn,
      rate: line.gstRate ?? 0,
    })),
  );

  const placeOfSupply =
    invoice.placeOfSupply ?? `${INVOICE_COMPANY.stateCode}-${INVOICE_COMPANY.stateName}`;

  const showPaid = invoice.paid !== false && Boolean(invoice.paymentMethod);
  const paymentLabel = invoice.paymentMethod ? invoice.paymentMethod.toUpperCase() : "";

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        {/* Header: TAX INVOICE + brand --------------------------------- */}
        <View style={styles.topRow}>
          <View>
            <Text style={styles.taxInvoice}>TAX INVOICE</Text>
            <Text style={styles.original}>ORIGINAL FOR RECIPIENT</Text>

            <View style={styles.companyBlock}>
              <Text style={styles.companyName}>{INVOICE_COMPANY.name}</Text>
              <Text style={styles.companyLine}>
                GSTIN {INVOICE_COMPANY.gstin}    PAN {INVOICE_COMPANY.pan}
              </Text>
              {INVOICE_COMPANY.addressLines.map((line) => (
                <Text key={line} style={styles.companyLine}>
                  {line}
                </Text>
              ))}
              <Text style={styles.companyLine}>
                Mobile {INVOICE_COMPANY.mobile}    Email {INVOICE_COMPANY.email}
              </Text>
            </View>
          </View>

          <View>
            <View style={styles.brandWrap}>
              <View style={styles.brandMark}>
                <Text style={styles.brandMarkText}>FF</Text>
              </View>
              <View>
                <View style={{ flexDirection: "row" }}>
                  <Text style={styles.brandFancy}>FANCY</Text>
                  <Text style={styles.brandFawn}>FAWN</Text>
                </View>
                <Text style={styles.brandSub}>KIDS WEAR</Text>
              </View>
            </View>

            <View style={styles.invoiceMeta}>
              <Text style={styles.metaLine}>
                Invoice #: {invoice.invoiceNumber}
              </Text>
              <Text style={styles.metaLine}>
                Invoice Date: {billDate(invoice.date)}
              </Text>
            </View>
          </View>
        </View>

        {/* Customer + place of supply -------------------------------- */}
        <View style={styles.twoCol}>
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>Customer Details:</Text>
            <Text style={styles.customerName}>
              {invoice.customerName ?? "Walk-in customer"}
            </Text>
            {invoice.customerPhone ? (
              <Text style={styles.small}>Ph: {invoice.customerPhone}</Text>
            ) : null}
          </View>
          <View style={{ width: 190 }}>
            <Text style={styles.sectionTitle}>Place of Supply:</Text>
            <Text style={styles.small}>{placeOfSupply}</Text>
          </View>
        </View>

        {/* Item table ------------------------------------------------ */}
        <View style={styles.table}>
          <View style={styles.th}>
            <Text style={[styles.headCell, styles.colNo]}>#</Text>
            <Text style={[styles.headCell, styles.colItem]}>Item</Text>
            <Text style={[styles.headCell, styles.colRate]}>Rate / Item</Text>
            <Text style={[styles.headCell, styles.colDisc]}>Disc (%)</Text>
            <Text style={[styles.headCell, styles.colQty]}>Qty</Text>
            <Text style={[styles.headCell, styles.colTaxable]}>Taxable Value</Text>
            <Text style={[styles.headCell, styles.colTax]}>Tax Amount</Text>
            <Text style={[styles.headCell, styles.colAmount]}>Amount</Text>
          </View>

          {invoice.lines.map((line, index) => {
            const tax = taxes[index];
            const gross = line.unitPrice * line.qty;
            const discPercent =
              tax.discount > 0 && gross > 0
                ? Math.round((tax.discount / gross) * 100)
                : 0;
            const variant =
              [line.size, line.color].filter(Boolean).join(" · ") || null;
            const rate = line.gstRate ?? 0;

            return (
              <View key={`${line.sku ?? line.name}-${index}`} style={styles.tr}>
                <Text style={[styles.cell, styles.colNo]}>{index + 1}</Text>
                <View style={styles.colItem}>
                  <Text style={styles.itemName}>{line.name}</Text>
                  {variant ? <Text style={styles.itemMeta}>{variant}</Text> : null}
                  <Text style={styles.itemMeta}>HSN: {line.hsn || "-"}</Text>
                </View>
                <Text style={[styles.cell, styles.colRate]}>
                  {fmt(line.unitPrice)}
                </Text>
                <Text style={[styles.cell, styles.colDisc]}>
                  {tax.discount > 0 ? `${fmt(tax.discount)} (${discPercent}%)` : "-"}
                </Text>
                <Text style={[styles.cell, styles.colQty]}>{line.qty}</Text>
                <Text style={[styles.cell, styles.colTaxable]}>
                  {fmt(tax.taxable)}
                </Text>
                <Text style={[styles.cell, styles.colTax]}>
                  {fmt(tax.tax)} ({rate}%)
                </Text>
                <Text style={[styles.cell, styles.colAmount]}>
                  {fmt(tax.amount)}
                </Text>
              </View>
            );
          })}
        </View>

        {/* Totals ---------------------------------------------------- */}
        <View style={styles.totalsWrap}>
          <View style={styles.totalsBox}>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Taxable Amount</Text>
              <Text style={styles.totalValue}>{money(taxableTotal)}</Text>
            </View>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>
                {singleRate !== null ? `CGST ${singleRate / 2}%` : "CGST"}
              </Text>
              <Text style={styles.totalValue}>{money(cgstTotal)}</Text>
            </View>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>
                {singleRate !== null ? `SGST ${singleRate / 2}%` : "SGST"}
              </Text>
              <Text style={styles.totalValue}>{money(sgstTotal)}</Text>
            </View>
            <View style={[styles.totalRow, styles.grandRow]}>
              <Text style={styles.grandLabel}>Total</Text>
              <Text style={styles.grandValue}>{money(invoice.total)}</Text>
            </View>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Total Discount</Text>
              <Text style={styles.totalValue}>{money(invoice.discount)}</Text>
            </View>
          </View>
        </View>

        <View style={styles.summaryRow}>
          <Text style={styles.totalLabel}>
            Total Items / Qty : {invoice.lines.length} /{totalQty}
          </Text>
        </View>

        <View style={styles.wordsRow}>
          <Text style={styles.wordsLabel}>Total amount (in words): </Text>
          <Text style={styles.wordsValue}>{amountInWords(invoice.total)}</Text>
        </View>

        {showPaid ? (
          <View style={styles.paidBanner}>
            <Text style={styles.paidCheck}>✓</Text>
            <Text style={styles.paidLabel}>Amount Paid</Text>
            <Text style={styles.paidMeta}>
              {money(invoice.total)} Paid via {titleCase(paymentLabel)} on{" "}
              {paidDate(invoice.date)}
            </Text>
          </View>
        ) : null}

        {/* HSN tax summary ------------------------------------------- */}
        <View style={styles.taxTable}>
          <View style={styles.taxHead}>
            <Text style={[styles.headCell, styles.tHsn]}>HSN/SAC</Text>
            <Text style={[styles.headCell, styles.tTaxable]}>Taxable Value</Text>
            <Text style={[styles.headCell, styles.tRate]}>Central Tax</Text>
            <Text style={[styles.headCell, styles.tAmount]}>Amount</Text>
            <Text style={[styles.headCell, styles.tRate2]}>State Tax</Text>
            <Text style={[styles.headCell, styles.tAmount2]}>Amount</Text>
            <Text style={[styles.headCell, styles.tTotal]}>Total Tax</Text>
          </View>

          {summary.map((row) => (
            <View key={`${row.hsn}-${row.rate}`} style={styles.taxRow}>
              <Text style={[styles.cell, styles.tHsn]}>{row.hsn}</Text>
              <Text style={[styles.cell, styles.tTaxable]}>{fmt(row.taxable)}</Text>
              <Text style={[styles.cell, styles.tRate]}>{row.rate / 2}%</Text>
              <Text style={[styles.cell, styles.tAmount]}>{fmt(row.cgst)}</Text>
              <Text style={[styles.cell, styles.tRate2]}>{row.rate / 2}%</Text>
              <Text style={[styles.cell, styles.tAmount2]}>{fmt(row.sgst)}</Text>
              <Text style={[styles.cell, styles.tTotal]}>{fmt(row.totalTax)}</Text>
            </View>
          ))}

          <View style={styles.taxTotalRow}>
            <Text style={[styles.cell, styles.tHsn, styles.bankLabel]}>TOTAL</Text>
            <Text style={[styles.cell, styles.tTaxable, styles.bankLabel]}>
              {fmt(taxableTotal)}
            </Text>
            <Text style={[styles.cell, styles.tRate]} />
            <Text style={[styles.cell, styles.tAmount, styles.bankLabel]}>
              {fmt(cgstTotal)}
            </Text>
            <Text style={[styles.cell, styles.tRate2]} />
            <Text style={[styles.cell, styles.tAmount2, styles.bankLabel]}>
              {fmt(sgstTotal)}
            </Text>
            <Text style={[styles.cell, styles.tTotal, styles.bankLabel]}>
              {fmt(taxTotal)}
            </Text>
          </View>
        </View>

        {/* UPI / bank / signature ------------------------------------ */}
        <View style={styles.bottomRow}>
          <View style={styles.upiCol}>
            <Text style={styles.sectionTitle}>Pay using UPI:</Text>
            <View style={styles.qrBox}>
              <Text style={styles.qrText}>UPI QR</Text>
            </View>
            <Text style={styles.small}>{INVOICE_BANK.upiId}</Text>
          </View>

          <View style={styles.bankCol}>
            <Text style={styles.sectionTitle}>Bank Details:</Text>
            <Text style={styles.bankLine}>
              <Text style={styles.bankLabel}>Bank: </Text>
              {INVOICE_BANK.bank}
            </Text>
            <Text style={styles.bankLine}>
              <Text style={styles.bankLabel}>Account Holder: </Text>
              {INVOICE_BANK.accountHolder}
            </Text>
            <Text style={styles.bankLine}>
              <Text style={styles.bankLabel}>Account #: </Text>
              {INVOICE_BANK.accountNumber}
            </Text>
            <Text style={styles.bankLine}>
              <Text style={styles.bankLabel}>IFSC Code: </Text>
              {INVOICE_BANK.ifsc}
            </Text>
            <Text style={styles.bankLine}>
              <Text style={styles.bankLabel}>Branch: </Text>
              {INVOICE_BANK.branch}
            </Text>
          </View>

          <View style={styles.signCol}>
            <Text style={styles.signFor}>For {INVOICE_COMPANY.name}</Text>
            <View style={styles.signSpace} />
            <View style={styles.signLine}>
              <Text style={styles.signLabel}>Authorized Signatory</Text>
            </View>
          </View>
        </View>

        {/* Footer ---------------------------------------------------- */}
        <Text style={styles.policy}>
          <Text style={styles.bankLabel}>Exchange &amp; Return Policy: </Text>
          {INVOICE_POLICY}
        </Text>
        <Text style={styles.pageLine}>
          Page 1 / 1   •   This is a computer generated document and requires no
          signature.
        </Text>
      </Page>
    </Document>
  );
}

/** Renders the bill to a PDF blob in the browser. */
export async function generateInvoicePdf(invoice: InvoiceData): Promise<Blob> {
  const blob = await pdf(<InvoiceDocument invoice={invoice} />).toBlob();
  if (!blob || blob.size === 0) {
    throw new Error("Generated invoice PDF is empty.");
  }
  return blob;
}
