/**
 * Turn a spreadsheet (.xlsx or .csv) into invoice lines: description, quantity, unit price.
 * Finds the header row by its words (English or Swahili); without one it assumes
 * column A = description, B = quantity, C = unit price. Totals / VAT rows and empty rows are skipped.
 * Runs in the browser: the file never leaves the computer until the invoice is saved.
 */
export type SheetLine = { description: string; quantity: number; unitPrice: number }
export type SheetResult = { lines: SheetLine[]; skipped: number; columns: string }

type Cell = string | number | boolean | Date | null | undefined

const H = {
  description: /^(description|desc|item|items|product|products|name|particulars|details|goods|service|jina|bidhaa|maelezo|huduma)\b/i,
  quantity: /^(qty|quantity|quantities|pcs|pieces|units?|no\.? of|count|idadi|kiasi)\b/i,
  unitPrice: /^(unit ?price|price|rate|unit cost|cost|bei|bei ya)\b/i,
  total: /^(total|amount|line total|sum|jumla|kiasi cha pesa)\b/i,
}
const SKIP_ROW = /^(sub ?total|total|grand total|vat|tax|discount|jumla|kodi|punguzo|balance|amount due)\b/i

const MAX_ROWS = 500
const MAX_BYTES = 5 * 1024 * 1024

/** "TSh 1,200", "1.200,50", "1 200", 1200 -> number (NaN when not a number) */
export function toNumber(v: Cell): number {
  if (typeof v === 'number') return v
  if (v == null || typeof v === 'boolean' || v instanceof Date) return NaN
  let s = String(v).replace(/[^\d.,\-]/g, '')
  if (!s) return NaN
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  else if (s.includes(',')) s = /,\d{1,2}$/.test(s) ? s.replace(',', '.') : s.replace(/,/g, '')
  else if ((s.match(/\./g) || []).length > 1 || /^\d{1,3}\.\d{3}$/.test(s)) s = s.replace(/\./g, '') // 1.200.000 / 35.000 = thousands
  return Number(s)
}
const text = (v: Cell) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? '').trim())

function parseCsv(src: string): Cell[][] {
  const sep = (src.split('\n')[0].match(/;/g) || []).length > (src.split('\n')[0].match(/,/g) || []).length ? ';' : ','
  const rows: string[][] = []
  let row: string[] = [], cell = '', q = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (q) { if (c === '"' && src[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') q = false; else cell += c }
    else if (c === '"') q = true
    else if (c === sep) { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && src[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows
}

export async function readSheet(file: File): Promise<SheetResult> {
  if (file.size > MAX_BYTES) throw new Error('The file is larger than 5 MB.')
  const name = file.name.toLowerCase()
  let rows: Cell[][]
  if (name.endsWith('.csv') || file.type === 'text/csv') rows = parseCsv(await file.text())
  else if (name.endsWith('.xlsx')) {
    const { readSheet: readFirstSheet } = await import('read-excel-file/browser')
    rows = (await readFirstSheet(file)) as Cell[][] // first sheet of the workbook
  } else if (name.endsWith('.xls')) throw new Error('Old .xls files are not supported. In Excel choose File → Save As → Excel Workbook (.xlsx), then import that.')
  else throw new Error('Choose an Excel (.xlsx) or CSV file.')
  rows = rows.slice(0, MAX_ROWS + 20)

  // header row: the first of the top 15 rows that names a description column and a quantity or price column
  let headerAt = -1
  const col = { description: 0, quantity: 1, unitPrice: 2, total: -1 }
  for (let r = 0; r < Math.min(15, rows.length) && headerAt < 0; r++) {
    const cells = rows[r].map(text)
    const find = (re: RegExp) => cells.findIndex((c) => re.test(c))
    const d = find(H.description), qn = find(H.quantity), p = find(H.unitPrice), t = find(H.total)
    if (d >= 0 && (qn >= 0 || p >= 0 || t >= 0)) { headerAt = r; col.description = d; col.quantity = qn; col.unitPrice = p; col.total = t }
  }
  const columns = headerAt >= 0
    ? `row ${headerAt + 1}: ${[['description', col.description], ['quantity', col.quantity], ['unit price', col.unitPrice], ['total', col.total]].filter(([, i]) => (i as number) >= 0).map(([k, i]) => `${k} = column ${String.fromCharCode(65 + (i as number))}`).join(', ')}`
    : 'no header found: column A = description, B = quantity, C = unit price'

  const lines: SheetLine[] = []
  let skipped = 0
  for (const row of rows.slice(headerAt + 1)) {
    const description = text(row[col.description]).replace(/\s+/g, ' ').slice(0, 500)
    if (!description && row.every((c) => !text(c))) continue // empty row
    if (!description || SKIP_ROW.test(description)) { skipped++; continue }
    const qtyRaw = col.quantity >= 0 ? toNumber(row[col.quantity]) : NaN
    const quantity = Number.isFinite(qtyRaw) && qtyRaw > 0 ? Math.round(qtyRaw * 1000) / 1000 : 1
    let unitPrice = col.unitPrice >= 0 ? toNumber(row[col.unitPrice]) : NaN
    if (!(unitPrice > 0) && col.total >= 0) { const t = toNumber(row[col.total]); if (t > 0) unitPrice = t / quantity }
    if (!(unitPrice >= 0)) unitPrice = 0
    lines.push({ description, quantity, unitPrice: Math.round(unitPrice * 100) / 100 })
    if (lines.length >= MAX_ROWS) break
  }
  return { lines, skipped, columns }
}
