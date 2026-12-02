/**
 * Refresh QT-2026-0001 — professional RFQ table layout + copy.
 * Run: node scripts/update-mylink-quotation-full-specs.mjs
 */
import { createClient } from "@supabase/supabase-js"
import {
  buildItems,
  buildMylinkQuotationScope,
  buildMylinkTerms,
  buildProjectTables,
  grandTotalFromRows,
  loadEnv,
} from "./import-mylink-rfq-to-quotation.mjs"

const INVOICE_NUMBER = "QT-2026-0001"

async function main() {
  loadEnv()
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
  const { data: row, error: fetchErr } = await sb
    .from("invoices")
    .select("id,payload")
    .eq("invoice_number", INVOICE_NUMBER)
    .single()
  if (fetchErr || !row) throw fetchErr || new Error("Quotation not found")

  const gt = grandTotalFromRows()
  const nextPayload = {
    ...row.payload,
    companyTagline: "INNOVATIONS AND RESEARCH",
    fromName: "Honic Company Limited",
    projectTables: buildProjectTables(gt),
    items: buildItems(),
    itemsTableTitle: "",
    quotationScope: buildMylinkQuotationScope(),
    termsText: buildMylinkTerms(INVOICE_NUMBER),
    thankYouLine: "Thank you for the opportunity to quote. We remain available for any clarification.",
    totals: { subtotal: gt, taxAmount: 0, grandTotal: gt },
  }

  const { error } = await sb
    .from("invoices")
    .update({
      payload: nextPayload,
      subtotal: gt,
      grand_total: gt,
      updated_at: new Date().toISOString(),
    })
    .eq("id", row.id)
  if (error) throw error
  console.log("Updated", INVOICE_NUMBER, "— professional Description / Technical specification layout.")
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})