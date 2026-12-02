/**
 * Update QT-2026-0001 (DDP TZS) + create TR-2026-0005 technical report in admin.
 * Run: node scripts/store-mylink-admin-documents.mjs
 */
import fs from "fs"
import path from "path"
import { createClient } from "@supabase/supabase-js"
import {
  CLIENT_NAME,
  DDP_LINES,
  PROFORMA_REF,
  QUOTATION_NUMBER,
  RFQ_REF,
  buildDdpProjectTables,
  buildDdpSimpleItems,
  grandTotalFromDdpLines,
  money,
  moneyTotal,
  totalQtyFromDdpLines,
} from "./mylink-ddp-lines.mjs"

const QUOTATION_ID = "7ecf92cb-86b8-4104-8f54-ebfd6548d132"
const REPORT_NUMBER = "TR-2026-0005"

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

function loadEnv() {
  for (const line of fs.readFileSync(path.join(process.cwd(), ".env.local"), "utf8").split("\n")) {
    const m = line.match(/^([^#=]+)=(.*)$/)
    if (m) process.env[m[1].trim()] = m[2].trim()
  }
}

function buildQuotationTerms() {
  return `**1. Basis of offer.** All amounts are in **TZS**. Prices are **DDP Dar es Salaam** (landed), inclusive of international freight, marine insurance, TRA import duties, levies and customs clearance. Proforma reference **${PROFORMA_REF}**; client RFQ **${RFQ_REF}**.

**2. Validity and reference.** This quotation **${QUOTATION_NUMBER}** is valid for **sixty (60) calendar days** from the issue date.

**3. Delivery.** Indicative lead time: ENERPAC lines (items 3 to 5) **2 to 3 weeks** via air freight; custom ABM crane and welding booths (items 1 and 2) **4 to 6 weeks** including factory fabrication and proof-load testing.

**4. Payment.** As requested in the RFQ: **thirty (30) days after delivery**, subject to credit approval; alternatively **50% advance** on LPO with balance on delivery where agreed in writing.

**5. Documentation.** Brand-new equipment with OEM serial numbers, operation manuals, **proof-load test certificate** (item 1), 12-month OEM warranty, datasheets and country-of-origin records.

Technical compliance evaluation report **${REPORT_NUMBER}** is issued alongside this quotation.`
}

function buildTechnicalSections() {
  const commercialLines = DDP_LINES.map(
    (row, i) =>
      `Line ${i + 1}: ${row.title}. Quantity **${row.qty}** at **TZS ${money(row.unit)}** each. Line total **TZS ${moneyTotal(row.qty * row.unit)}** (DDP Dar es Salaam).`
  ).join("\n\n")

  return [
    {
      id: "mylink-sec-1",
      title: "1. Executive Summary",
      status: "RFQ technical review complete",
      body:
        `Following a structured engineering review of Bill of Quantities **${RFQ_REF}**, Honic Company Limited evaluated each line item against original equipment manufacturer factory standards, Tanzania occupational safety expectations, and the stated operational environment at ${CLIENT_NAME} in Namtumbo.\n\n` +
        `Three catalogue lines (ENERPAC models RR5020, SCR256H and RSM200) align with exact OEM designations and published performance data. Two lines (the 5 tonne hydraulic folding crane and the 3.0 metre welding curtain booth) contain technical features that are not available on standard off the shelf units without factory customization or a deliberate change in frame materials. Supplying those two items literally as generic shelf stock would either fail the RFQ, omit mandatory safety evidence, or introduce avoidable risk in daily workshop use.\n\n` +
        `This report documents the compliance position item by item, states the consultancy recommendations adopted for quotation **${QUOTATION_NUMBER}**, and explains how the delivered Duty Paid Dar es Salaam commercial offer was built. Formal pricing appears in quotation **${QUOTATION_NUMBER}** and proforma **${PROFORMA_REF}**.`,
    },
    {
      id: "mylink-sec-2",
      title: "2. Scope and Method of Review",
      status: "Documented audit trail",
      body:
        `The review covered manufacturer datasheets, publicly available ABM Cranes engineering data for model ABM MH 6264, ENERPAC catalogue specifications, applicable EN and UL references for welding curtains, and the complete text of **${RFQ_REF}** dated 1 December 2026.\n\n` +
        `Each requirement was classified as **exact match**, **match with accessory or operational condition**, or **gap requiring engineered recommendation**. No line was marked compliant without noting hidden dependencies (for example hydraulic power units not listed in the RFQ). Where a gap exists, Honic recorded the recommended compliant pathway and the basis of the unit price in the linked quotation.\n\n` +
        `MYLINK COMPANY LIMITED remains the client decision maker on final acceptance of recommended upgrades. Honic will only procure against a written Local Purchase Order that references this report and the quotation number.`,
    },
    {
      id: "mylink-sec-3",
      title: "3. Item 1: Five Tonne Hydraulic Folding Crane",
      status: "Custom OEM build recommended",
      body:
        `**Client requested specification.** ABM Cranes make, rated lifting capacity 5,000 kilograms (5 tonnes), adjustable telescopic boom, hydraulic lifting cylinder operated by manual pump, heavy duty structure steel frame, folding or retractable support legs, heavy duty industrial castor wheels, swivel hook with safety latch, multiple boom extension positions, mechanical locking and overload protection, and a proof load test certificate.\n\n` +
        `**Technical gaps on standard equipment.** ABM standard 5 tonne workshop crane type ABM MH 6264 is normally supplied with a rigid welded steel base approximately 1,800 millimetres by 1,050 millimetres rather than folding or retractable legs as written in the RFQ. Standard shelf units often ship without a factory witnessed proof load test certificate and may omit an integrated hydraulic overload relief valve unless those features are specified before fabrication. The 5,000 kilogram nameplate capacity applies at the inner retracted boom position. Capacity reduces to about 4,000 kilograms at mid boom and about 2,500 kilograms at full extension. Operators must be briefed on derating to avoid unsafe lifts.\n\n` +
        `**Consultancy recommendation.** Honic recommends **Option A**: procure ABM MH 6264 custom built to order with reinforced folding or retractable outrigger legs, integrated hydraulic overload protection valve, swivel hook with safety latch, and a factory witnessed proof load test to 125 percent of rated load. This option is reflected in quotation line 1 and includes documentation suitable for client safety files.\n\n` +
        `**Alternative pathway.** **Option B** is the LiftMate LiFC5000 five tonne workshop crane (United Kingdom origin) which includes folding legs, overload protection, and CE or LOLER proof load certification as standard. Capital cost is materially higher (indicatively about TZS 56,800,000 landed) and was not selected for the linked quotation because Option A meets the RFQ at lower cost while remaining OEM traceable through ABM.\n\n` +
        `**Commercial reference.** Quantity **1** at **TZS 11,435,272** DDP Dar es Salaam (quotation **${QUOTATION_NUMBER}**).`,
    },
    {
      id: "mylink-sec-4",
      title: "4. Item 2: Welding Movable Curtain Booth",
      status: "Steel frame upgrade",
      body:
        `**Client requested specification.** Free standing booth 3.0 metres width by 1.8 metres height, heavy duty dark green vinyl, UV resistance per EN 25980, ignition resistance per UL 94VTM, protection against glare and sparks, suitable for industrial welding.\n\n` +
        `**Technical gaps identified.** A lightweight plastic frame is unsuitable for continuous industrial welding. Hot welding spatter, slag and radiant heat can warp or melt plastic tubing, which creates a collapse hazard and short service life. A single 3.0 metre span without a stiff metal structure or ballast is prone to instability in workshop drafts unless additional engineering measures are applied.\n\n` +
        `**Consultancy recommendation.** Honic recommends replacing the plastic frame with a powder coated heavy duty tubular steel frame fitted with industrial castor wheels for controlled mobility. The curtain remains full height 3.0 by 1.8 metres, manufactured from heavy duty dark green vinyl certified to EN 25980 and UL 94VTM. Configuration may be supplied as one wide screen or as a three panel hinged booth for superior stability. This solution preserves the RFQ performance intent while meeting realistic heat and spark exposure in Namtumbo workshop conditions.\n\n` +
        `**Compliance statement.** Curtain material standards in the RFQ are retained. The change is limited to the structural system, which is an uplift for safety and durability rather than a reduction in protective performance.\n\n` +
        `**Commercial reference.** Quantity **2** at **TZS 2,890,040** each. Line total **TZS 5,780,080** DDP Dar es Salaam.`,
    },
    {
      id: "mylink-sec-5",
      title: "5. Item 3: Fifty Tonne Double Acting Cylinder (ENERPAC RR5020)",
      status: "Exact OEM model",
      body:
        `**Client requested specification.** ENERPAC model RR5020, 50 tonnes capacity, double acting cylinder.\n\n` +
        `**Technical status.** The ENERPAC RR5020 is an exact catalogue match: 50 tonne (498 kilonewton) capacity, 511 millimetre stroke, 700 bar maximum working pressure, supplied with CR400 quick couplers as standard.\n\n` +
        `**Operational advisory.** The RR5020 is a standalone double acting hydraulic cylinder. It is not a self contained bottle jack. Safe operation requires a compatible **700 bar (10,000 psi) double acting hydraulic pump**, a four way directional control valve, and two rated high pressure hydraulic hoses. If MYLINK workshop already operates such a power pack, only the cylinders and couplers are required. If not, Honic can quote an optional accessory kit after written confirmation of the existing workshop hydraulics inventory.\n\n` +
        `**Documentation.** Units will ship with OEM serial numbers, ENERPAC operation and maintenance literature, and warranty registration materials.\n\n` +
        `**Commercial reference.** Quantity **2** at **TZS 45,575,676** each. Line total **TZS 91,151,352** DDP Dar es Salaam.`,
    },
    {
      id: "mylink-sec-6",
      title: "6. Item 4: Twenty Five Tonne Hand Pump Set (ENERPAC SCR256H)",
      status: "Complete OEM package",
      body:
        `**Client requested specification.** ENERPAC SCR256H hydraulic hand pump set, 25 tonne capability, 158 millimetre cylinder stroke, 700 bar working pressure.\n\n` +
        `**Technical status.** This line is **fully compliant** as a factory integrated set. The package includes RC256 twenty five tonne single acting cylinder (158 millimetre stroke), P392 two speed manual hydraulic pump, 1.8 metre high pressure hose, calibrated pressure gauge, and CR400 quick couplers. No technical deviation from the RFQ is required.\n\n` +
        `**Application note.** The set is suitable for controlled lifting and pressing tasks where a portable hand powered unit is preferred. Operators must observe ENERPAC maximum stroke and pressure limits and use only specified hydraulic fluid grades.\n\n` +
        `**Commercial reference.** Quantity **1** at **TZS 13,415,544** DDP Dar es Salaam.`,
    },
    {
      id: "mylink-sec-7",
      title: "7. Item 5: Twenty Tonne Low Height Cylinder (ENERPAC RSM200)",
      status: "Exact OEM model",
      body:
        `**Client requested specification.** ENERPAC model RSM200, 20 tonnes capacity, low height cylinder.\n\n` +
        `**Technical status.** The ENERPAC RSM200, commonly referred to as the Flat Jack family, matches the RFQ: 20 tonne capacity, approximately 51 millimetre collapsed height, 11 millimetre stroke, 700 bar rating. This is appropriate for jacking in confined clearances such as machine beds and structural alignments.\n\n` +
        `**Operational advisory.** Because stroke is short, users must plan shim packs or staged lifting sequences for larger vertical movements. Cylinder orientation and load centring must follow ENERPAC guidance to avoid side loading.\n\n` +
        `**Commercial reference.** Quantity **2** at **TZS 6,211,236** each. Line total **TZS 12,422,472** DDP Dar es Salaam.`,
    },
    {
      id: "mylink-sec-8",
      title: "8. Consolidated Commercial Offer",
      status: `${totalQtyFromDdpLines()} pieces DDP Dar`,
      body:
        `All prices below are quoted **Delivered Duty Paid Dar es Salaam, Tanzania**. They include OEM sourcing, international freight (air or sea as appropriate per line), marine insurance where applicable, Tanzania Revenue Authority import duties and levies, and local customs clearance coordinated by Honic.\n\n` +
        commercialLines +
        `\n\n**Grand total DDP Dar es Salaam: TZS ${money(grandTotalFromDdpLines())}** for **${totalQtyFromDdpLines()}** pieces in total.\n\n` +
        `The itemized schedule with unit and line totals is formally reproduced in quotation **${QUOTATION_NUMBER}** and proforma **${PROFORMA_REF}**. USD equivalent for budgeting may be calculated at the exchange rate stated on the proforma where required.`,
    },
    {
      id: "mylink-sec-9",
      title: "9. Delivery, Documentation, Warranty and Payment",
      status: "Aligned with RFQ payment intent",
      body:
        `**Quotation validity.** Quotation **${QUOTATION_NUMBER}** remains valid for **sixty (60) calendar days** from the report date unless withdrawn in writing. Proforma **${PROFORMA_REF}** is valid for **thirty (30) days** from issue for bank and finance processing.\n\n` +
        `**Indicative delivery timeline.** ENERPAC catalogue items (lines 3, 4 and 5) typically arrive within **two to three weeks** after receipt of Local Purchase Order and any agreed advance, using express international air freight to Dar es Salaam. Custom fabricated ABM crane and steel frame welding booths (lines 1 and 2) typically require **four to six weeks** including factory customization, proof load testing where applicable, and sea or air transit.\n\n` +
        `**Documentation supplied.** Brand new equipment with manufacturer serial numbers, operation and maintenance manuals in English where available, 12 month OEM warranty terms, proof load test certificate for line 1, and import declaration copies as required for client asset registration.\n\n` +
        `**Payment terms offered.** Either **sixty (60) percent advance** on Local Purchase Order with **forty (40) percent** upon delivery and inspection in Dar es Salaam, or the RFQ preference of **thirty (30) days after delivery** where credit approval is granted in writing. Honic will not place OEM factory orders without a signed acceptance of this report and the quotation.\n\n` +
        `**Consultancy closure.** Honic remains available for an on site or video technical briefing with MYLINK engineering and procurement staff before order placement. Please direct clarifications to **support@honiccompany.com** or **+255 786 957 939**, quoting **${REPORT_NUMBER}**.`,
    },
  ]
}

function buildTechnicalReportPayload(gt) {
  const sections = buildTechnicalSections()
  const closureNote =
    `Enclosure: Quotation **${QUOTATION_NUMBER}** (grand total **TZS ${money(gt)}** DDP Dar es Salaam) and proforma **${PROFORMA_REF}**.\n\n` +
    "Please confirm in writing acceptance of specifications, recommended upgrades on lines 1 and 2, and payment terms before Honic instructs OEM factories to commence fabrication."

  return {
    documentKind: "technical_report",
    dashboardScope: "main",
    invoiceNumber: REPORT_NUMBER,
    reportNumber: REPORT_NUMBER,
    reportTitle: "TECHNICAL COMPLIANCE EVALUATION & PROCUREMENT REPORT",
    documentRevision: "Rev. 01",
    confidentiality: `Confidential. Issued for ${CLIENT_NAME} only.`,
    clientName: CLIENT_NAME,
    clientAddress:
      "Namtumbo, Tanzania\nTel: 0653886699\nEmail: mylinkcompanyltd@gmail.com\nTIN: 105-158-750",
    toName: CLIENT_NAME,
    toAddress:
      "Namtumbo, Tanzania\n0653886699 | mylinkcompanyltd@gmail.com\nTIN: 105-158-750",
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
    machineName: "Workshop lifting and welding safety equipment package",
    serialNumber: "N/A (multi item supply)",
    application: `Procurement and compliance support under ${RFQ_REF}`,
    subject:
      "Technical specification review, compliance gaps, engineered recommendations, and DDP commercial offer for heavy lifting and workshop safety equipment",
    problemDescription:
      "MYLINK COMPANY LIMITED invited suppliers to quote workshop tools per RFQ. Honic assessed each line for OEM compliance, operational safety, and completeness of the bill of quantities before issuing a DDP commercial response.",
    closureNote,
    preparedByName: "Abdulaziz Gift Halekwa",
    preparedByTitle: "Technical Procurement & Engineering",
    signerName: "Abdulaziz Gift Halekwa",
    signerTitle: "Honic Company Limited",
    sections,
    invoiceLogo: LOGO,
    stampImage: STAMP,
    signatureImage: SIGNATURE,
    currency: "TZS",
    totals: { subtotal: gt, taxAmount: 0, grandTotal: gt },
    linkedInvoiceNumber: QUOTATION_NUMBER,
  }
}

async function upsertQuotation(sb, gt) {
  const { data: row, error } = await sb.from("invoices").select("payload").eq("id", QUOTATION_ID).single()
  if (error || !row) throw error || new Error("Quotation not found")

  const nextPayload = {
    ...row.payload,
    invoiceNumber: QUOTATION_NUMBER,
    documentKind: "quotation",
    clientName: CLIENT_NAME,
    clientEmail: "mylinkcompanyltd@gmail.com",
    clientPhone: "0653886699",
    clientAddress: "Namtumbo, Tanzania\nTIN: 105-158-750",
    referenceNumber: RFQ_REF,
    currency: "TZS",
    fromName: "Honic Company Limited",
    fromAddress: COMPANY_ADDRESS,
    fromEmail: "support@honiccompany.com",
    fromPhone: "+255 786 957 939",
    companyTagline: "INNOVATIONS AND RESEARCH",
    footerAddress: FOOTER_ADDRESS,
    footerEmail: "support@honiccompany.com",
    footerPhone: "+255 786 957 939",
    invoiceLogo: LOGO,
    stampImage: STAMP,
    signatureImage: SIGNATURE,
    signerName: "Authorized Signatory",
    signerTitle: "Abdulaziz Gift Halekwa",
    quotationScope:
      `Response to **${RFQ_REF}**. DDP Dar es Salaam supply of workshop lifting and welding safety equipment. ` +
      `Technical evaluation **${REPORT_NUMBER}** attached in admin.`,
    termsText: buildQuotationTerms(),
    thankYouLine: "Thank you for the opportunity to quote. We remain available for any clarification.",
    projectTables: buildDdpProjectTables(),
    items: buildDdpSimpleItems(),
    totals: { subtotal: gt, taxAmount: 0, grandTotal: gt },
    issueDate: "2026-12-02",
    dueDate: "2026-01-31",
  }

  const { error: upErr } = await sb
    .from("invoices")
    .update({
      client_name: CLIENT_NAME,
      invoice_number: QUOTATION_NUMBER,
      issue_date: "2026-12-02",
      due_date: "2026-01-31",
      currency: "TZS",
      subtotal: gt,
      tax_amount: 0,
      grand_total: gt,
      payload: nextPayload,
      updated_at: new Date().toISOString(),
    })
    .eq("id", QUOTATION_ID)
  if (upErr) throw upErr
}

async function upsertTechnicalReport(sb, gt) {
  const payload = buildTechnicalReportPayload(gt)
  const { data: existing } = await sb.from("invoices").select("id").eq("invoice_number", REPORT_NUMBER).maybeSingle()

  if (existing?.id) {
    const { error } = await sb
      .from("invoices")
      .update({
        client_name: CLIENT_NAME,
        payload,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id)
    if (error) throw error
    return existing.id
  }

  const now = new Date().toISOString()
  const record = {
    invoice_number: REPORT_NUMBER,
    client_name: CLIENT_NAME,
    issue_date: "2026-12-02",
    due_date: null,
    currency: "TZS",
    subtotal: 0,
    tax_amount: 0,
    grand_total: 0,
    created_by: null,
    payload,
    created_at: now,
    updated_at: now,
  }

  const { data, error } = await sb.from("invoices").insert(record).select("id, invoice_number").single()
  if (error) throw error
  return data.id
}

async function main() {
  loadEnv()
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
  const gt = grandTotalFromDdpLines()

  await upsertQuotation(sb, gt)
  const reportId = await upsertTechnicalReport(sb, gt)

  console.log("Quotation updated:", QUOTATION_NUMBER, "TZS", money(gt))
  console.log("Technical report:", REPORT_NUMBER, "id", reportId)
  console.log("Open quotation: /invoices?invoiceNumber=" + encodeURIComponent(QUOTATION_NUMBER))
  console.log("Open report: /technical-reports?invoiceId=" + reportId)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})