/**
 * MYLINK RFQ + DDP Dar commercial lines (TZS). Single source for admin quotation & report.
 */

export const CLIENT_NAME = "MYLINK COMPANY LIMITED"
export const RFQ_REF = "MYLINK/RFQ/2026/001"
export const QUOTATION_NUMBER = "QT-2026-0001"
export const PROFORMA_REF = "PFI-2026-1202"
export const GRAND_TOTAL_TZS = 134_204_720

export const DDP_LINES = [
  {
    title: "ABM Cranes 5T Hydraulic Mobile Floor Crane (Model ABM-MH-6264)",
    specs: [
      "Custom factory order: folding / retractable support legs (RFQ-compliant alternative to standard rigid base)",
      "Integrated hydraulic overload relief valve and swivel hook with safety latch",
      "Rated lifting capacity 5,000 kg (5 tonnes); telescopic boom with mechanical locking",
      "Manual hydraulic pump; high-pressure hydraulic system; heavy-duty structure steel frame",
      "Heavy-duty industrial castor wheels; multiple boom extension positions",
      "Factory-witnessed proof-load test certificate (125% of rated load) supplied",
      "Load derating per OEM: 5,000 kg inner boom; reduce capacity at mid / full extension",
    ],
    uom: "Pc",
    qty: 1,
    unit: 11_435_272,
  },
  {
    title: "Free-standing welding curtain booth (3.0 m × 1.8 m)",
    specs: [
      "Upgraded powder-coated tubular steel frame with industrial castors (replaces plastic frame for heat/spatter safety)",
      "Full-height 3.0 m × 1.8 m dark green vinyl welding curtain",
      "UV resistant per EN 25980; ignition resistant per UL 94VTM",
      "Robust eyelets; protects surrounding areas from glare and welding sparks",
      "Suitable for all levels of welding environments",
    ],
    uom: "Pc",
    qty: 2,
    unit: 2_890_040,
  },
  {
    title: "ENERPAC RR5020 double-acting hydraulic cylinder (50 t)",
    specs: [
      "Brand: ENERPAC; model RR5020; capacity 50 tonnes (498 kN)",
      "Double-acting cylinder; 511 mm stroke; 700 bar max working pressure",
      "CR400 quick couplers supplied",
      "Operational note: requires 700 bar double-acting hydraulic pump, 4-way valve and two high-pressure hoses (optional kit quoted on request)",
    ],
    uom: "Pc",
    qty: 2,
    unit: 45_575_676,
  },
  {
    title: "ENERPAC SCR256H hydraulic cylinder & hand pump set",
    specs: [
      "RC256 25-ton single-acting cylinder, 158 mm stroke",
      "P392 two-speed manual hydraulic pump, 700 bar",
      "1.8 m high-pressure hose, calibrated pressure gauge, CR400 quick couplers",
      "Complete OEM catalog package — 100% RFQ-compliant",
    ],
    uom: "Pc",
    qty: 1,
    unit: 13_415_544,
  },
  {
    title: "ENERPAC RSM200 low-height hydraulic cylinder (20 t)",
    specs: [
      "Brand: ENERPAC; model RSM200 (“Flat-Jac”)",
      "Capacity 20 tonnes; 51 mm collapsed height; 11 mm stroke; 700 bar",
      "Exact OEM match to RFQ specification",
    ],
    uom: "Pc",
    qty: 2,
    unit: 6_211_236,
  },
]

export function money(n) {
  return Number(n).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })
}

export function moneyTotal(n) {
  return Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function specBlock(lines) {
  return lines.map((line) => `• ${line}`).join("\n")
}

export function grandTotalFromDdpLines() {
  return DDP_LINES.reduce((sum, row) => sum + row.qty * row.unit, 0)
}

export function totalQtyFromDdpLines() {
  return DDP_LINES.reduce((sum, row) => sum + row.qty, 0)
}

export function buildDdpProjectTables() {
  const gt = grandTotalFromDdpLines()
  const columns = [
    { key: "sn", label: "SN", align: "center" },
    { key: "item", label: "Description", align: "left" },
    { key: "spec", label: "Technical specification", align: "left" },
    { key: "uom", label: "UoM", align: "center" },
    { key: "qty", label: "Qty", align: "center" },
    { key: "unitPrice", label: "Unit price", align: "right" },
    { key: "totalPrice", label: "Total price", align: "right" },
  ]
  const rows = DDP_LINES.map((row, i) => ({
    sn: String(i + 1),
    item: row.title,
    spec: specBlock(row.specs),
    uom: row.uom,
    qty: String(row.qty),
    unitPrice: money(row.unit),
    totalPrice: moneyTotal(row.qty * row.unit),
  }))
  return {
    sections: [
      {
        title: "SUPPLY OF WORKSHOP TOOLS AND EQUIPMENT (DDP DAR ES SALAAM)",
        columns,
        rows,
        subtotal: moneyTotal(gt),
      },
    ],
  }
}

export function buildDdpSimpleItems() {
  return DDP_LINES.map((row, i) => ({
    id: `mylink-ddp-${i + 1}`,
    description: row.title,
    quantity: row.qty,
    unitPrice: row.unit,
  }))
}