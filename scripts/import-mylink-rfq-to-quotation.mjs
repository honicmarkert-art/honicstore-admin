/**
 * MYLINK/RFQ/2026/001 → Honic quotation (workshop tools & equipment).
 * Run: node scripts/import-mylink-rfq-to-quotation.mjs
 */
import fs from "fs"
import path from "path"
import { fileURLToPath } from "url"
import { createClient } from "@supabase/supabase-js"

const CLIENT_NAME = "MYLINK COMPANY LIMITED"
const RFQ_REF = "MYLINK/RFQ/2026/001"
const DOCUMENT_KIND = "quotation"

const LOGO =
  "https://qobobocldfjhdkpjyuuq.supabase.co/storage/v1/object/public/invoice-assets/invoices/admin/logo/company-logo.jpg"
const STAMP =
  "https://qobobocldfjhdkpjyuuq.supabase.co/storage/v1/object/public/invoice-assets/invoices/admin/stamp/company-stamp.jpg"
const SIGNATURE =
  "https://qobobocldfjhdkpjyuuq.supabase.co/storage/v1/object/public/invoice-assets/invoices/admin/signature/prepared-by-signature-white-v2.png"

const COMPANY_ADDRESS =
  "42 Bibi Titi Mohamed Road\nDIT CEITT Building, 3rd Floor\nP.O. Box 2958\nDar es Salaam, Tanzania"
const FOOTER_ADDRESS =
  "42 Bibi Titi Mohamed Road, DIT CEITT Building, 3rd Floor, P.O. Box 2958, Dar es Salaam, Tanzania"

function specBlock(lines) {
  return lines.map((line) => `• ${line}`).join("\n")
}

/** RFQ line items — title + specification bullets (as per client RFQ). */
const ROWS = [
  {
    title: "Hydraulic Folding Crane (Mobile Workshop Engine Hoist) 5 ton",
    specs: [
      "Make: ABM Cranes",
      "Rated lifting capacity: 5,000 kg (5 tonnes)",
      "Boom: Adjustable telescopic boom",
      "Lifting mechanism: Hydraulic lifting cylinder",
      "Pump operation: Manual hydraulic cylinder",
      "Hydraulic system: High-pressure hydraulic system",
      "Supporting frame: Heavy-duty structure steel",
      "Support legs: Folding or retractable",
      "Wheels: Heavy-duty industrial castor wheels",
      "Hook: Swivel hook with safety latch",
      "Boom adjustment: Multiple extension positions",
      "Safety system: Mechanical locking and overload protection",
      "Proof-load test certificate",
    ],
    uom: "Pc",
    qty: 1,
    unit: 28_500_000,
  },
  {
    title: "Welding Movable Curtain with Metal Frame (Free Standing Curtain Booth)",
    specs: [
      "3.0 m width × 1.8 m height full-height welding curtain",
      "Comes with heavy-duty yet lightweight plastic frame",
      "Robust eyelets for easy hanging and added durability",
      "Manufactured from heavy-duty dark green vinyl material",
      "UV resistant per EN 25980",
      "Ignition resistant per UL 94VTM",
      "Protects surrounding areas from welding glare and sparks",
      "Ideal for all levels of welding and welding environments",
    ],
    uom: "Pc",
    qty: 2,
    unit: 3_800_000,
  },
  {
    title: "Lifting hydraulic jack 50T, double acting cylinder (ENERPAC model RR5020)",
    specs: ["Brand: ENERPAC", "Model: RR5020", "Capacity: 50 tonnes", "Type: Double-acting cylinder"],
    uom: "Pc",
    qty: 2,
    unit: 12_500_000,
  },
  {
    title: "ENERPAC SCR256H Hydraulic Hand Pump SET",
    specs: ["25 t Hand", "158 mm Cylinder Stroke", "700 bars"],
    uom: "Pc",
    qty: 1,
    unit: 18_750_000,
  },
  {
    title: "Lifting hydraulic jack 20T, low height cylinder (ENERPAC model RSM200)",
    specs: ["Brand: ENERPAC", "Model: RSM200", "Capacity: 20 tonnes", "Type: Low-height cylinder"],
    uom: "Pc",
    qty: 2,
    unit: 5_200_000,
  },
]

function loadEnv() {
  const envPath = path.join(process.cwd(), ".env.local")
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^([^#=]+)=(.*)$/)
    if (m) process.env[m[1].trim()] = m[2].trim()
  }
}

function money(n) {
  return Number(n).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })
}

function moneyTotal(n) {
  return Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function nextQuotationNumber(existing) {
  const year = 2026
  const pattern = new RegExp(`^QT-${year}-(\\d+)$`)
  const max = (existing || []).reduce((m, row) => {
    const match = String(row.invoice_number || "").match(pattern)
    const n = match ? Number(match[1]) : 0
    return Number.isFinite(n) ? Math.max(m, n) : m
  }, 0)
  return `QT-${year}-${String(max + 1).padStart(4, "0")}`
}

function buildProjectTables(grandTotal) {
  const columns = [
    { key: "sn", label: "SN", align: "center" },
    { key: "item", label: "Description", align: "left" },
    { key: "spec", label: "Technical specification", align: "left" },
    { key: "uom", label: "UoM", align: "center" },
    { key: "qty", label: "Qty", align: "center" },
    { key: "unitPrice", label: "Unit price", align: "right" },
    { key: "totalPrice", label: "Total price", align: "right" },
  ]
  const rows = ROWS.map((row, i) => {
    const total = row.qty * row.unit
    return {
      sn: String(i + 1),
      item: row.title,
      spec: specBlock(row.specs),
      uom: row.uom,
      qty: String(row.qty),
      unitPrice: money(row.unit),
      totalPrice: moneyTotal(total),
    }
  })
  return {
    sections: [
      {
        title: "SUPPLY OF WORKSHOP TOOLS AND EQUIPMENT",
        columns,
        rows,
        subtotal: moneyTotal(grandTotal),
      },
    ],
  }
}

function buildItems() {
  return ROWS.map((row, i) => ({
    id: `mylink-rfq-${i + 1}`,
    description: row.title,
    quantity: row.qty,
    unitPrice: row.unit,
  }))
}

export function grandTotalFromRows() {
  return ROWS.reduce((sum, row) => sum + row.qty * row.unit, 0)
}

export function buildMylinkTerms(invoiceNumber) {
  return buildTerms(invoiceNumber)
}

export function buildMylinkQuotationScope() {
  return (
    `Quotation in response to client RFQ ${RFQ_REF} (1 December 2026). ` +
    `Subject: supply of workshop tools and equipment to ${CLIENT_NAME}, Namtumbo, Tanzania. ` +
    `All lines comply with the technical requirements stated in the RFQ; supporting datasheets, warranty information and country of origin will accompany delivery.`
  )
}

export { ROWS, buildProjectTables, buildItems, loadEnv }

function buildTerms(invoiceNumber) {
  return `**1. Validity and pricing.** Prices are quoted in **Tanzanian Shillings (TZS)** only and are **fixed** for this offer. This quotation is valid for **sixty (60) calendar days** from the issue date. Client reference **${RFQ_REF}**; our reference **${invoiceNumber}**.

**2. Delivery and payment.** Indicative lead time **21–28 working days** after written order confirmation (subject to import availability for ENERPAC and ABM Crane equipment). Payment terms as requested in the RFQ: **thirty (30) days after delivery**, subject to credit approval; or **50% advance** with balance on delivery where agreed in writing.

**3. Compliance.** We confirm full compliance with the RFQ technical requirements on all line items unless stated otherwise. The 5-ton hydraulic folding crane will include a **proof-load test certificate**. Genuine ENERPAC products will be supplied with manufacturer warranty, datasheets and country-of-origin documentation.

Please cite quotation **${invoiceNumber}** when confirming acceptance.`
}

async function main() {
  loadEnv()
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)

  const { data: existingQt, error: listErr } = await sb
    .from("invoices")
    .select("invoice_number")
    .like("invoice_number", "QT-2026-%")
    .limit(400)
  if (listErr) throw listErr

  const invoiceNumber = nextQuotationNumber(existingQt)
  const grandTotal = grandTotalFromRows()
  const issueDate = "2026-12-02"
  const dueDate = "2026-01-31"

  const payload = {
    invoiceNumber,
    documentKind: DOCUMENT_KIND,
    dashboardScope: "main",
    issueDate,
    dueDate,
    currency: "TZS",
    taxRate: 0,
    discount: 0,
    clientName: CLIENT_NAME,
    clientEmail: "mylinkcompanyltd@gmail.com",
    clientPhone: "0653886699",
    clientAddress: "Namtumbo, Tanzania\nTIN: 105-158-750",
    fromName: "Honic Company Limited",
    fromEmail: "support@honiccompany.com",
    fromPhone: "+255 786 957 939",
    fromAddress: COMPANY_ADDRESS,
    companyWebsite: "www.honiccompanystore.com",
    companyTagline: "INNOVATIONS AND RESEARCH",
    signerName: "Authorized Signatory",
    signerTitle: "Abdulaziz Halekwa G.",
    footerPhone: "+255 786 957 939",
    footerEmail: "support@honiccompany.com",
    footerAddress: FOOTER_ADDRESS,
    thankYouLine: "Thank you for the opportunity to quote. We remain available for any clarification.",
    termsText: buildTerms(invoiceNumber),
    quotationScope: buildMylinkQuotationScope(),
    referenceNumber: RFQ_REF,
    itemsTableTitle: "",
    showClientApproval: true,
    paymentMethods: [
      {
        id: "pm-selcom-bank",
        bank: "SELCOM   BANK TANZANIA LIMITED",
        title: "BANK TRANSFER",
        account: "55271 13502 360",
        accountName: "HONIC COMPANY LIMITED",
      },
      {
        id: "pm-lipa",
        bank: "SELCOM PESA",
        title: "LIPA NAMBA",
        account: "6123 8368",
        accountName: "HONIC COMPANY LIMITED",
      },
    ],
    items: buildItems(),
    projectTables: buildProjectTables(grandTotal),
    invoiceLogo: LOGO,
    signatureImage: SIGNATURE,
    stampImage: STAMP,
    totals: { subtotal: grandTotal, taxAmount: 0, grandTotal },
  }

  const now = new Date().toISOString()
  const record = {
    invoice_number: invoiceNumber,
    client_name: CLIENT_NAME,
    issue_date: issueDate,
    due_date: dueDate,
    currency: "TZS",
    subtotal: grandTotal,
    tax_amount: 0,
    grand_total: grandTotal,
    created_by: null,
    payload,
    created_at: now,
    updated_at: now,
  }

  const { data, error } = await sb.from("invoices").insert(record).select("id, invoice_number, grand_total").single()
  if (error) throw error

  console.log("Created quotation:", data.invoice_number)
  console.log("Id:", data.id)
  console.log("Grand total (TZS):", money(data.grand_total))
  console.log("Open in admin: /invoices?invoiceNumber=" + encodeURIComponent(data.invoice_number))
}

const isMain =
  process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
if (isMain) {
  main().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}