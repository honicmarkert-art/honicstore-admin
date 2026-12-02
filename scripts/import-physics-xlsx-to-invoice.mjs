/**
 * Import C:\Users\sieme\Downloads\physics.xlsx → INV-2026-U-HCIR-0001 (lab consumables).
 * Run: node scripts/import-physics-xlsx-to-invoice.mjs
 */
import fs from "fs"
import path from "path"
import { createClient } from "@supabase/supabase-js"

const INVOICE_NUMBER = "INV-2026-U-HCIR-0001"
const XLSX_PATH = process.env.PHYSICS_XLSX || "C:/Users/sieme/Downloads/physics.xlsx"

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

/** Embedded from physics.xlsx Sheet2 (lab consumables). */
const ROWS = [
  ["Spectral Tubes/Lamps kit", "Hydrogen, helium, Sodium and Mercury", "PC", 10, 150000, 1500000],
  ["Logic gates", "7400,7402,7404,7408 7432 7486", "PC", 400, 3500, 1400000],
  ["Operational Amplifier", "741", "PC", 30, 1500, 45000],
  ["Rectifier diodes", "IN 4007", "PC", 100, 1000, 100000],
  ["Light Emitting Diodes", "Red, green, Yellow, Blue", "PC", 400, 1000, 400000],
  ["Power Cables", "Instrument Cables", "PC", 80, 5000, 400000],
  ["Fuse", "1A, 13A", "PC", 200, 500, 100000],
  ["Stop watches", "YS-802 Or equivalent", "PC", 50, 30000, 1500000],
  ["Tapes", "Insulation, Duct, cello tapes", "PC", 100, 2000, 200000],
  ["LED Lamps", "4 feet complete Fitting", "PC", 50, 12000, 600000],
  ["Soldering wire and soldering flux", "0.8MM 100g wire and Rosin paste flux 100g", "PC", 5, 50000, 250000],
  ["Hp Power adopter Cord", "For HP all-in-one desktop, 60 W, 18.5V", "PC", 10, 60000, 600000],
  ["Ultrasonic piezoelectric transducers", "60W 20-40KHz", "PC", 10, 50000, 500000],
  ["Rotary switch", "10 steps (or above)", "PC", 50, 5000, 250000],
  ["Computer Mouse", "Wired, Optical sensor, Hp X900", "PC", 30, 30000, 900000],
  ["Digital multimeters", "Auto-ranging or manual selection", "PC", 6, 90000, 540000],
  ["Batteries", "9V", "PC", 23, 5000, 115000],
  ["Gloves/protective gagets", "Powder free", "PC", 1, 150000, 150000],
  ["Zinc nitatre hexahydrate", "Purity 99%", "500gm", 1, 50000, 50000],
  ["Ethenol/acetone", "Absolute (99.9%)", "2.5L", 2, 200000, 400000],
]

function buildProjectTables() {
  const columns = [
    { key: "sn", label: "S/N", align: "center" },
    { key: "item", label: "Item", align: "left" },
    { key: "spec", label: "Specification", align: "left" },
    { key: "uom", label: "UoM", align: "center" },
    { key: "qty", label: "Qty", align: "right" },
    { key: "unitPrice", label: "Unit Cost", align: "right" },
    { key: "totalPrice", label: "Est. Amount", align: "right" },
  ]
  const rows = ROWS.map(([item, spec, uom, qty, unit, amount], i) => ({
    sn: String(i + 1),
    item,
    spec,
    uom,
    qty: String(qty),
    unitPrice: money(unit),
    totalPrice: moneyTotal(amount),
  }))
  return {
    sections: [
      {
        title: "4. LAB CONSUMABLES",
        columns,
        rows,
        subtotal: moneyTotal(10_000_000),
      },
    ],
  }
}

function buildSimpleItems() {
  return ROWS.map(([item, , , qty, unit], i) => ({
    id: `physics-${i + 1}`,
    description: item,
    quantity: qty,
    unitPrice: unit,
  }))
}

async function main() {
  loadEnv()
  if (!fs.existsSync(XLSX_PATH)) {
    console.warn("Note: xlsx path not found at", XLSX_PATH, "— using embedded rows.")
  }
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
  const { data: row, error: fetchErr } = await sb
    .from("invoices")
    .select("id,payload,client_name")
    .eq("invoice_number", INVOICE_NUMBER)
    .single()
  if (fetchErr || !row) {
    console.error(fetchErr || "Invoice not found")
    process.exit(1)
  }

  const grandTotal = 10_000_000
  const nextPayload = {
    ...row.payload,
    clientName: "UDSM",
    itemsTableTitle: "",
    projectTables: buildProjectTables(),
    items: buildSimpleItems(),
    totals: { subtotal: grandTotal, taxAmount: 0, grandTotal },
    hiddenFromList: false,
  }
  const clientName = String(nextPayload.clientName || "UDSM").trim()

  const { data, error } = await sb
    .from("invoices")
    .update({
      client_name: clientName,
      subtotal: grandTotal,
      tax_amount: 0,
      grand_total: grandTotal,
      payload: nextPayload,
      updated_at: new Date().toISOString(),
    })
    .eq("id", row.id)
    .select("id,invoice_number,client_name,grand_total,is_hidden")
    .single()

  if (error) {
    console.error(error)
    process.exit(1)
  }
  console.log("Updated invoice:", data)
  console.log("Open in admin:", `/invoices?id=${data.id}`)
}

main()