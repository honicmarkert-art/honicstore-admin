/**
 * English installation payment agreement (4 instalments; 1st higher, 3 equal).
 * Stores as documentKind agreement → Agreement Studio (AGR-2026-xxxx).
 * Run: node scripts/create-skt-installment-mkataba.mjs
 */
import fs from "fs"
import path from "path"
import { createClient } from "@supabase/supabase-js"

const CLIENT_NAME = "SKT"
const INVOICE_NUMBER = "INV-2026-ECT-HCIR-0001"
const INVOICE_ID = "5c1108d4-afbf-4441-b448-87d77d691035"
const AGREEMENT_NUMBER = "AGR-2026-0001"
const LEGACY_TR_NUMBER = "TR-2026-0006"

const INSTALLATION_TOTAL_TZS = 270_000
const FIRST_SHARE = 0.4

const LOGO =
  "https://qobobocldfjhdkpjyuuq.supabase.co/storage/v1/object/public/invoice-assets/invoices/admin/logo/company-logo.jpg"
const STAMP =
  "https://qobobocldfjhdkpjyuuq.supabase.co/storage/v1/object/public/invoice-assets/invoices/admin/stamp/company-stamp.jpg"
const SIGNATURE =
  "https://qobobocldfjhdkpjyuuq.supabase.co/storage/v1/object/public/invoice-assets/invoices/admin/signature/prepared-by-signature-white-v2.png"

const FOOTER_ADDRESS =
  "42 Bibi Titi Mohamed Road, DIT CEITT Building, 3rd Floor, P.O. Box 2958, Dar es Salaam, Tanzania"

function loadEnv() {
  for (const line of fs.readFileSync(path.join(process.cwd(), ".env.local"), "utf8").split("\n")) {
    const m = line.match(/^([^#=]+)=(.*)$/)
    if (m) process.env[m[1].trim()] = m[2].trim()
  }
}

function money(n) {
  return Number(n).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })
}

function splitInstallments(total) {
  const first = Math.round(total * FIRST_SHARE)
  const each = Math.round((total - first) / 3)
  const adj = total - first - each * 3
  return [first + adj, each, each, each]
}

function buildSections(amounts, dates) {
  const [a1, a2] = amounts
  return [
    {
      id: "skt-ag-1",
      title: "1. Parties",
      status: "Binding agreement",
      body:
        `This Installation Payment Agreement is made between **Honic Company Limited** ("Supplier"), of 42 Bibi Titi Mohamed Road, DIT CEITT Building, 3rd Floor, P.O. Box 2958, Dar es Salaam, Tanzania, and **${CLIENT_NAME}** ("Customer").\n\n` +
        `The Supplier and the Customer are each referred to as a "Party" and together as the "Parties". The Customer's full registered name, address, and TIN shall be inserted on the signature page where indicated.`,
    },
    {
      id: "skt-ag-2",
      title: "2. Background and linked invoice",
      status: INVOICE_NUMBER,
      body:
        `The Customer is procuring electronic components and teaching laboratory equipment under Honic invoice **${INVOICE_NUMBER}** (Electronics Components Teaching supply; components, instruments, and related items per invoice line schedule).\n\n` +
        `This Agreement applies **only** to the **installation, assembly, bench setup, testing, and on site technical service** relating to that invoice. The Parties agree the installation fee covered here is **TZS ${money(INSTALLATION_TOTAL_TZS)}**, separate from component supply payments on the same invoice unless consolidated by written approval.\n\n` +
        `Supply of goods on **${INVOICE_NUMBER}** remains payable under the invoice terms until the Parties agree to merge schedules in writing.`,
    },
    {
      id: "skt-ag-3",
      title: "3. Installation payment schedule (four instalments)",
      status: "First instalment is higher",
      body:
        `The Customer shall pay the installation total of **TZS ${money(INSTALLATION_TOTAL_TZS)}** in **four (4) instalments** as follows:\n\n` +
        `Instalment 1 (due ${dates[0]}): **TZS ${money(amounts[0])}** (forty percent of the installation total)\n` +
        `Instalment 2 (due ${dates[1]}): **TZS ${money(amounts[1])}**\n` +
        `Instalment 3 (due ${dates[2]}): **TZS ${money(amounts[2])}**\n` +
        `Instalment 4 (due ${dates[3]}): **TZS ${money(amounts[3])}**\n\n` +
        `Instalments 2, 3, and 4 are **equal** to one another. The first instalment is **higher** than each of the other three.\n\n` +
        `All payments shall be made in Tanzanian Shillings to the Supplier bank or mobile money accounts stated on invoice **${INVOICE_NUMBER}**, with the invoice number and instalment number clearly quoted as the payment reference.`,
    },
    {
      id: "skt-ag-4",
      title: "4. Scope of installation services",
      status: "Technical service only",
      body:
        `Installation services include assembly of the specified electronic components, wiring and interconnection, basic functional testing, and handover briefing at the agreed site or Honic workshop, as described in invoice **${INVOICE_NUMBER}**.\n\n` +
        `The Supplier will not perform work outside the invoice scope without a written variation signed by both Parties and an agreed price adjustment.\n\n` +
        `The Customer shall provide safe access, power, workspace, and timely decisions so that installation can proceed without avoidable delay.`,
    },
    {
      id: "skt-ag-5",
      title: "5. Suspension, default, and governing law",
      status: "United Republic of Tanzania",
      body:
        `If an instalment is more than **seven (7) calendar days** overdue, the Supplier may pause installation work until the overdue amount is received in full.\n\n` +
        `If default continues beyond **fourteen (14) calendar days**, the Supplier may treat the Agreement as breached and pursue collection of sums due without waiving other legal remedies.\n\n` +
        `This Agreement is governed by the laws of the **United Republic of Tanzania**. Any amendment must be in writing and signed by both Parties.`,
    },
    {
      id: "skt-ag-6",
      title: "6. Execution and signatures",
      status: "Two originals recommended",
      body:
        `**For Honic Company Limited**\n\n` +
        `Name: _________________________________\n` +
        `Title: Authorized Signatory\n` +
        `Date: _________________________________\n` +
        `Signature and stamp: _________________________________\n\n` +
        `**For ${CLIENT_NAME}**\n\n` +
        `Registered name: _________________________________\n` +
        `Address: _________________________________\n` +
        `TIN: _________________________________\n` +
        `Name of signatory: _________________________________\n` +
        `Title: _________________________________\n` +
        `Date: _________________________________\n` +
        `Signature and stamp: _________________________________`,
    },
  ]
}

function buildAgreementPayload(amounts, dates) {
  const sections = buildSections(amounts, dates)
  return {
    documentKind: "agreement",
    dashboardScope: "main",
    invoiceNumber: AGREEMENT_NUMBER,
    reportNumber: AGREEMENT_NUMBER,
    reportTitle: "INSTALLATION PAYMENT AGREEMENT",
    documentRevision: "Rev. 00",
    confidentiality: `Private agreement for ${CLIENT_NAME}. Not for public distribution.`,
    clientName: CLIENT_NAME,
    clientAddress: "Address to be completed on signing\nDar es Salaam, Tanzania",
    toName: CLIENT_NAME,
    toAddress: "Address to be completed on signing\nDar es Salaam, Tanzania",
    fromName: "Honic Company Limited",
    fromEmail: "support@honiccompany.com",
    fromPhone: "+255 786 957 939",
    companyWebsite: "www.honiccompanystore.com",
    companyTagline: "INNOVATIONS AND RESEARCH",
    footerPhone: "+255 786 957 939",
    footerEmail: "support@honiccompany.com",
    footerAddress: FOOTER_ADDRESS,
    issueDate: "2026-12-02",
    reportDate: "2026-12-02",
    machineName: INVOICE_NUMBER,
    serialNumber: "N/A",
    application: "United Republic of Tanzania",
    subject: "Four instalment payment plan for installation services (electronic components project)",
    problemDescription:
      `The Customer requested to pay installation charges in four instalments. The first instalment shall be larger than the remaining three instalments, which shall be equal. Total installation amount: TZS ${money(INSTALLATION_TOTAL_TZS)}.`,
    closureNote:
      `Related invoice: **${INVOICE_NUMBER}**. Materials and prototype items are payable per the invoice material schedule.\n\n` +
      `By signing, the Customer confirms acceptance of this instalment plan for installation services only.`,
    preparedByName: "Authorized Signatory",
    preparedByTitle: "Honic Company Limited",
    signerName: "Authorized Signatory",
    signerTitle: "Honic Company Limited",
    sections,
    invoiceLogo: LOGO,
    stampImage: STAMP,
    signatureImage: SIGNATURE,
    currency: "TZS",
    totals: { subtotal: 0, taxAmount: 0, grandTotal: 0 },
    linkedInvoiceNumber: INVOICE_NUMBER,
  }
}

async function upsertAgreement(sb, payload) {
  const { data: existing } = await sb.from("invoices").select("id").eq("invoice_number", AGREEMENT_NUMBER).maybeSingle()
  if (existing?.id) {
    await sb
      .from("invoices")
      .update({ client_name: CLIENT_NAME, payload, updated_at: new Date().toISOString() })
      .eq("id", existing.id)
    return existing.id
  }
  const now = new Date().toISOString()
  const { data, error } = await sb
    .from("invoices")
    .insert({
      invoice_number: AGREEMENT_NUMBER,
      client_name: CLIENT_NAME,
      issue_date: "2026-12-02",
      due_date: null,
      currency: "TZS",
      subtotal: 0,
      tax_amount: 0,
      grand_total: 0,
      payload,
      created_at: now,
      updated_at: now,
    })
    .select("id")
    .single()
  if (error) throw error
  return data.id
}

async function hideLegacyTechnicalReport(sb) {
  const { data } = await sb.from("invoices").select("id,payload").eq("invoice_number", LEGACY_TR_NUMBER).maybeSingle()
  if (!data?.id) return
  await sb
    .from("invoices")
    .update({
      payload: { ...data.payload, hiddenFromList: true, voided: false, documentKind: "technical_report" },
      updated_at: new Date().toISOString(),
    })
    .eq("id", data.id)
}

async function syncInvoiceSchedule(sb, amounts, dates) {
  const { data: row, error } = await sb.from("invoices").select("payload,client_name").eq("id", INVOICE_ID).single()
  if (error || !row) throw error || new Error("Invoice not found")

  const existing = row.payload.projectTables?.paymentSchedule || []
  const keep = existing.filter((p) => !/INSTALLATION/i.test(String(p.description || "")))
  const installPhases = amounts.map((amt, i) => ({
    phase: String(keep.length + i + 1),
    deadline: dates[i],
    amountRatio: i === 0 ? FIRST_SHARE : (1 - FIRST_SHARE) / 3,
    amountToPay: amt,
    description: i === 0 ? "INSTALLATION (1st instalment, higher)" : `INSTALLATION (instalment ${i + 1})`,
  }))

  const agreementNote = `**Installation agreement (${AGREEMENT_NUMBER}):** Installation services **TZS ${money(INSTALLATION_TOTAL_TZS)}** in four instalments (1st **TZS ${money(amounts[0])}**, then three equal payments of **TZS ${money(amounts[1])}** each).`
  const termsBase = String(row.payload.termsText || "").split("\n\n**Installation agreement")[0].trim()

  const nextPayload = {
    ...row.payload,
    projectTables: {
      ...(row.payload.projectTables || {}),
      paymentSchedule: [...keep, ...installPhases],
      hidePaymentSchedule: false,
    },
    termsText: `${termsBase}\n\n${agreementNote}`,
  }

  await sb
    .from("invoices")
    .update({ payload: nextPayload, updated_at: new Date().toISOString() })
    .eq("id", INVOICE_ID)
}

async function main() {
  loadEnv()
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)

  const amounts = splitInstallments(INSTALLATION_TOTAL_TZS)
  const dates = ["2026-12-15", "2026-01-15", "2026-02-15", "2026-03-15"]
  const payload = buildAgreementPayload(amounts, dates)

  const agreementId = await upsertAgreement(sb, payload)
  await hideLegacyTechnicalReport(sb)
  await syncInvoiceSchedule(sb, amounts, dates)

  console.log("Agreement stored:", AGREEMENT_NUMBER, "id", agreementId)
  console.log("Hidden legacy:", LEGACY_TR_NUMBER)
  console.log("Instalments (TZS):", amounts.map(money).join(", "))
  console.log("Open Agreement Studio: /agreements?invoiceId=" + agreementId)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})