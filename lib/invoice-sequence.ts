import { categoryReferenceCode, nextCategoryReference, referenceMatchesCategory } from "@/lib/project-reference"
import { currentProjectYear } from "@/lib/project-year"

const INVOICES_TABLE = "invoices"

type SupabaseQuery = {
  from: (table: string) => {
    select: (columns: string) => any
  }
}

export function invoiceNumberSeries(documentKind: string | undefined, year: number, clientName = ""): { pattern: RegExp; prefix: string; searchPrefix?: string; format: (value: string) => string } {
  if (documentKind === "technical_report") {
    const prefix = `TR-${year}-`
    return { pattern: new RegExp(`^TR-${year}-(\\d+)$`), prefix, format: (value) => `${prefix}${value}` }
  }
  if (documentKind === "agreement") {
    const prefix = `AGR-${year}-`
    return { pattern: new RegExp(`^AGR-${year}-(\\d+)$`), prefix, format: (value) => `${prefix}${value}` }
  }
  if (documentKind === "quotation") {
    const initials = clientInitials(clientName)
    const mark = initials ? `${initials}-HCIR` : "HCIR"
    const prefix = `QT-${year}-${mark}-`
    return {
      pattern: new RegExp(`^QT-${year}-(?:.*-)?HCIR-(\\d+)$`),
      prefix,
      // One running number for all clients: search every quotation of the year, not just these initials
      searchPrefix: `QT-${year}-`,
      format: (value) => `${prefix}${value}`,
    }
  }
  if (documentKind === "delivery_note") {
    const prefix = `DN-${year}-`
    return { pattern: new RegExp(`^DN-${year}-(\\d+)$`), prefix, format: (value) => `${prefix}${value}` }
  }
  const initials = clientInitials(clientName)
  const mark = initials ? `${initials}-HCIR` : "HCIR"
  // Pattern matches INV-year-initials-HCIR-number, but we search all invoices globally
  const prefix = `INV-${year}-${mark}-`
  return {
    // Pattern allows optional client initials: INV-yyyy-[initials]-HCIR-nnnn or INV-yyyy-HCIR-nnnn
    // Use non-capturing group for initials so capture group 1 is always the number
    pattern: new RegExp(`^INV-${year}-(?:.*-)?HCIR-(\\d+)$`),
    prefix,
    // One running number for all clients: search every invoice of the year, not just these initials
    searchPrefix: `INV-${year}-`,
    format: (value) => `${prefix}${value}`
  }
}

/** A number typed by hand when correcting a document: letters, digits and - / _ . only, 3–60 characters. */
export const DOCUMENT_NUMBER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9\-\/_.]{2,59}$/

export function clientInitials(name: string): string {
  const skip = new Set(["of", "and", "the", "for", "a", "an"])
  const letters = String(name || "")
    .split(/[^A-Za-z0-9]+/)
    .map((word) => word.trim())
    .filter((word) => word && !skip.has(word.toLowerCase()))
    .map((word) => word[0].toUpperCase())
  return letters.join("").slice(0, 4)
}

function nextFromMatches(values: string[], pattern: RegExp, format: (value: string) => string): string {
  const maxNum = values.reduce((max, value) => {
    const match = String(value || "").trim().match(pattern)
    const number = match ? Number(match[1]) : 0
    return Number.isFinite(number) ? Math.max(max, number) : max
  }, 0)
  return format(String(maxNum + 1).padStart(4, "0"))
}

export async function generateNextInvoiceNumber(supabase: SupabaseQuery, documentKind?: string, clientName = ""): Promise<string> {
  const year = new Date().getFullYear()
  const series = invoiceNumberSeries(documentKind, year, clientName)
  const { data, error } = await supabase
    .from(INVOICES_TABLE)
    .select("invoice_number")
    .like("invoice_number", `${series.searchPrefix || series.prefix}%`)
    .limit(5000)
  if (error) throw new Error(error.message)
  const numbers = (data || []).map((row: { invoice_number?: string }) => String(row?.invoice_number || ""))
  return nextFromMatches(numbers, series.pattern, series.format)
}

async function referencesForPrefix(supabase: SupabaseQuery, prefix: string): Promise<string[]> {
  const { data, error } = await supabase
    .from(INVOICES_TABLE)
    .select("payload")
    .or(`payload->>referenceNumber.like.${prefix}*`)
    .limit(400)
  if (error) throw new Error(error.message)
  return (data || [])
    .map((row: { payload?: { referenceNumber?: string } }) => String(row?.payload?.referenceNumber || "").trim())
    .filter(Boolean)
}

export async function referenceForCategory(supabase: SupabaseQuery, category: string, currentReference: string, ignoreReference = ""): Promise<string> {
  const categoryId = String(category || "")
  const code = categoryReferenceCode(categoryId)
  if (!code) return ""
  const current = String(currentReference || "").trim()
  const year = currentProjectYear()
  if (current && referenceMatchesCategory(current, categoryId, year) && current !== ignoreReference) return current
  const existing = await referencesForPrefix(supabase, `${code}-${year}-`)
  return nextCategoryReference(categoryId, existing.filter((value) => value !== ignoreReference), year)
}

export async function nextReferences(supabase: SupabaseQuery): Promise<Record<"fyp" | "side" | "research", string>> {
  const [fyp, side, research] = await Promise.all([
    referenceForCategory(supabase, "fyp", ""),
    referenceForCategory(supabase, "side", ""),
    referenceForCategory(supabase, "research", ""),
  ])
  return { fyp, side, research }
}
