import fs from "fs"
import path from "path"
import { createClient } from "@supabase/supabase-js"

const INVOICE_ID = "0fab16ef-d4c1-47e3-8b5b-963cd9b09ee5"
const INVOICE_NUMBER = "INV-2026-UDSM-HCIR-0108"

const termsText = `**1. Payment.** Full payment is due on or before the due date shown above. Use invoice number **${INVOICE_NUMBER}** as your payment reference when paying by bank transfer or Lipa Namba.

**2. Supply and delivery.** We will supply the lab consumables listed in section **4. LAB CONSUMABLES** as specified. Goods will be delivered to the agreed location after payment is confirmed, typically within **14–21 working days**, subject to availability.

**3. Inspection.** Please check all items within **48 hours** of delivery and report any shortage, damage, or incorrect supply in writing. Opened chemicals and consumables cannot be returned once delivered.`

for (const line of fs.readFileSync(path.join(process.cwd(), ".env.local"), "utf8").split("\n")) {
  const m = line.match(/^([^#=]+)=(.*)$/)
  if (m) process.env[m[1].trim()] = m[2].trim()
}

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
const { data: row, error: fetchErr } = await sb.from("invoices").select("payload").eq("id", INVOICE_ID).single()
if (fetchErr) throw fetchErr

const next = {
  ...row.payload,
  invoiceNumber: INVOICE_NUMBER,
  termsText,
  thankYouLine: "Thank you for your business. We appreciate the opportunity to support your laboratory.",
}

const { error } = await sb
  .from("invoices")
  .update({
    invoice_number: INVOICE_NUMBER,
    payload: next,
    updated_at: new Date().toISOString(),
  })
  .eq("id", INVOICE_ID)
if (error) throw error

console.log("Terms and conditions saved (%d characters).", termsText.length)