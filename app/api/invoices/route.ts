import { NextRequest, NextResponse } from "next/server"
import { withAdmin } from "@/lib/route"
import { parseProjectYear, projectYearOrFilter, recordInProjectYear } from "@/lib/project-year"
import { DOCUMENT_NUMBER_PATTERN, generateNextInvoiceNumber, nextReferences, referenceForCategory } from "@/lib/invoice-sequence"
import { clearInvoiceReadCache, invoiceCacheKey, readInvoiceCache, writeInvoiceCache } from "@/lib/invoice-read-cache"
import { LIST_INVOICE_SELECT, withSlimPayload, withoutPayments } from "@/lib/invoice-row"
import { z } from "zod"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
const INVOICES_TABLE = "invoices"

const saveInvoiceSchema = z.object({
  invoiceId: z.string().uuid().optional(),
  invoiceNumber: z.string().optional().default(""),
  dashboardScope: z.enum(["main", "project"]).optional().default("main"),
  clientName: z.string().trim().min(1).max(200),
  issueDate: z.string().optional().default(""),
  dueDate: z.string().optional().default(""),
  currency: z.string().optional().default("TZS"),
  totals: z
    .object({
      subtotal: z.coerce.number().nonnegative().default(0),
      taxAmount: z.coerce.number().nonnegative().default(0),
      grandTotal: z.coerce.number().nonnegative().default(0),
    })
    .default({ subtotal: 0, taxAmount: 0, grandTotal: 0 }),
})

export const POST = withAdmin(async ({ request, user, profile, db, audit }) => {
  const reply = (body: unknown) => NextResponse.json(profile.role === "owner" ? body : withoutPayments(body))
  try {

    const supabase = db

    const body = await request.json()
    const parsed = saveInvoiceSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid invoice payload", details: parsed.error.issues.map((i) => i.message).join(", ") },
        { status: 400 }
      )
    }
    const invoice = parsed.data
    const clientName = invoice.clientName.trim()

    if (invoice.invoiceId) {
      const { data: existing, error: existingError } = await supabase
        .from(INVOICES_TABLE)
        .select("id, invoice_number, created_by, voided:payload->voided")
        .eq("id", invoice.invoiceId)
        .single()
      if (existingError || !existing) {
        return NextResponse.json({ error: "Invoice not found for update", details: existingError?.message }, { status: 404 })
      }
      if ((existing as any).voided === true) {
        return NextResponse.json({ error: "This document is void and can no longer be changed. Create a new one instead." }, { status: 409 })
      }

      const now = new Date().toISOString()
      // The number can be corrected by hand on a saved document; it must stay unique (the database refuses duplicates)
      const requestedNumber = String(invoice.invoiceNumber || "").trim()
      if (requestedNumber && requestedNumber !== existing.invoice_number && !DOCUMENT_NUMBER_PATTERN.test(requestedNumber)) {
        return NextResponse.json({ error: "Use only letters, numbers and - / _ . in the number (3 to 60 characters)." }, { status: 400 })
      }
      const fixedInvoiceNumber = requestedNumber || String(existing.invoice_number || "").trim()
      const referenceNumber = await referenceForCategory(supabase, String(body?.projectCategory || ""), String(body?.referenceNumber || ""))
      const updateRecord = {
        invoice_number: fixedInvoiceNumber,
        client_name: clientName,
        issue_date: invoice.issueDate || null,
        due_date: invoice.dueDate || null,
        currency: invoice.currency || "TZS",
        subtotal: invoice.totals.subtotal,
        tax_amount: invoice.totals.taxAmount,
        grand_total: invoice.totals.grandTotal,
        created_by: existing.created_by || user?.id || null,
        payload: { ...body, referenceNumber, dashboardScope: invoice.dashboardScope, invoiceNumber: fixedInvoiceNumber, clientName },
        updated_at: now,
      }
      const updateResult = await supabase
        .from(INVOICES_TABLE)
        .update(updateRecord)
        .eq("id", invoice.invoiceId)
        .select()
        .single()
      if (updateResult.error?.code === "23505") {
        return NextResponse.json({ error: `${fixedInvoiceNumber} is already used by another document. Choose a different number.` }, { status: 409 })
      }
      if (updateResult.error) {
        return NextResponse.json(
          {
            error: "Failed to update invoice",
            details: updateResult.error.message,
            hint: `Ensure table '${INVOICES_TABLE}' exists and matches the migration schema.`,
          },
          { status: 500 }
        )
      }
    await audit("DOCUMENT_UPDATED", { resourceType: "invoice", resourceId: invoice.invoiceId, number: fixedInvoiceNumber, client: clientName, ...(fixedInvoiceNumber !== existing.invoice_number ? { previousNumber: existing.invoice_number } : {}) })
    clearInvoiceReadCache()
    return reply({ success: true, invoice: updateResult.data })
  }

    const documentKind = String(body?.documentKind || "invoice")
    const referenceNumber = await referenceForCategory(supabase, String(body?.projectCategory || ""), "")
    body.referenceNumber = referenceNumber

    let insertResult: any = null
    let lastError: any = null
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const now = new Date().toISOString()
      const generatedInvoiceNumber = await generateNextInvoiceNumber(supabase, documentKind, clientName)
      const record = {
        invoice_number: generatedInvoiceNumber,
        client_name: clientName,
        issue_date: invoice.issueDate || null,
        due_date: invoice.dueDate || null,
        currency: invoice.currency || "TZS",
        subtotal: invoice.totals.subtotal,
        tax_amount: invoice.totals.taxAmount,
        grand_total: invoice.totals.grandTotal,
        created_by: user?.id || null,
        payload: {
          ...body,
          documentKind,
          dashboardScope: invoice.dashboardScope,
          invoiceNumber: generatedInvoiceNumber,
          reportNumber:
            documentKind === "technical_report" || documentKind === "agreement"
              ? generatedInvoiceNumber
              : body?.reportNumber,
        },
        created_at: now,
        updated_at: now,
      }
      insertResult = await supabase.from(INVOICES_TABLE).insert(record).select().single()
      if (!insertResult.error) break
      lastError = insertResult.error
      // Retry only on duplicate invoice number race.
      if (String(insertResult.error?.code || "") !== "23505") break
    }

    if (insertResult.error) {
      return NextResponse.json(
        {
          error: "Failed to save invoice",
          details: insertResult.error.message || lastError?.message,
          hint: `Ensure table '${INVOICES_TABLE}' exists and matches the migration schema.`,
        },
        { status: 500 }
      )
    }

    await audit("DOCUMENT_CREATED", { resourceType: "invoice", resourceId: insertResult.data.id, number: insertResult.data.invoice_number, kind: documentKind, client: clientName })
    clearInvoiceReadCache()
    return reply({ success: true, invoice: insertResult.data })
  } catch (error: any) {
    return NextResponse.json(
      { error: "Internal server error", details: error?.message || "Unknown error" },
      { status: 500 }
    )
  }
})

export const GET = withAdmin(async ({ request, db, profile }) => {
  // staff never get payment records or paid totals (owners only)
  const reply = (body: unknown) => NextResponse.json(profile.role === "owner" ? body : withoutPayments(body))
  try {

    const supabase = db

    const nextNumberKind = String(request.nextUrl.searchParams.get("nextNumber") || "").trim()
    if (["invoice", "quotation", "delivery_note", "technical_report", "agreement"].includes(nextNumberKind)) {
      const clientName = String(request.nextUrl.searchParams.get("clientName") || "")
      const invoiceNumber = await generateNextInvoiceNumber(supabase, nextNumberKind, clientName)
      return NextResponse.json({ success: true, invoiceNumber })
    }

    if (request.nextUrl.searchParams.get("nextReferences") === "1") {
      const references = await nextReferences(supabase)
      return NextResponse.json({ success: true, references })
    }

    const nextReferenceCategory = String(request.nextUrl.searchParams.get("nextReference") || "").trim()
    if (["fyp", "side", "research"].includes(nextReferenceCategory)) {
      const referenceNumber = await referenceForCategory(supabase, nextReferenceCategory, "")
      return NextResponse.json({ success: true, referenceNumber })
    }

    const invoiceNumberLookup = String(request.nextUrl.searchParams.get("invoiceNumber") || "").trim()
    if (invoiceNumberLookup) {
      const { data, error } = await supabase
        .from(INVOICES_TABLE)
        .select("*")
        .eq("invoice_number", invoiceNumberLookup)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle()
      if (error) {
        return NextResponse.json({ error: "Failed to fetch source document", details: error.message }, { status: 500 })
      }
      return reply({ success: true, invoice: data || null })
    }

    const cachedList = readInvoiceCache<Record<string, unknown>>(invoiceCacheKey(request.nextUrl))
    if (cachedList) return reply(cachedList)

    const q = String(request.nextUrl.searchParams.get("clientName") || "").trim()
    const scope = request.nextUrl.searchParams.get("scope") === "project" ? "project" : "main"
    const summaryOnly = request.nextUrl.searchParams.get("summaryOnly") === "true"
    const year = parseProjectYear(request.nextUrl.searchParams.get("year"))
    const limit = Math.min(year ? 1000 : 100, Math.max(1, Number(request.nextUrl.searchParams.get("limit") || 50)))
    const documentKindParam = String(request.nextUrl.searchParams.get("documentKind") || "").trim()
    const documentKind =
      documentKindParam === "invoice" ||
      documentKindParam === "quotation" ||
      documentKindParam === "delivery_note" ||
      documentKindParam === "technical_report" ||
      documentKindParam === "agreement"
        ? documentKindParam
        : null

    let invoices: any[] = []
    if (!summaryOnly) {
      let query = supabase
        .from(INVOICES_TABLE)
        .select(LIST_INVOICE_SELECT)
        .order("created_at", { ascending: false })
        .limit(limit)
        .or("payload->>usageTrackingRecord.is.null,payload->>usageTrackingRecord.eq.false")

      if (q) {
        query = query.ilike("client_name", `%${q}%`)
      }
      if (scope === "project") {
        query = query.or("payload->>dashboardScope.eq.project,payload->>dashboardScope.is.null")
      } else if (scope === "main") {
        query = query.or("payload->>dashboardScope.eq.main,payload->>dashboardScope.is.null")
      }
      if (documentKind) {
        query = query.or(`payload->>documentKind.eq.${documentKind}`)
      } else {
        query = query.or(
          "payload->>documentKind.is.null,payload->>documentKind.eq.invoice,payload->>documentKind.eq.quotation"
        )
        // Exclude delivery notes and technical reports from default invoice list.
      }
      if (year) query = query.or(projectYearOrFilter(year))

      const result = await query
      if (result.error) {
        return NextResponse.json(
          {
            error: "Failed to fetch invoices",
            details: result.error.message,
            hint: `Ensure table '${INVOICES_TABLE}' exists and RLS policies allow admin reads.`,
          },
          { status: 500 }
        )
      }
      invoices = (result.data || []).map((row: any) => withSlimPayload(row)).filter((row: any) => !year || recordInProjectYear(row, year)).map((row: any) => {
        const records = row?.payload?.payments?.records
        const paidTotal = Array.isArray(records)
          ? records.reduce((acc: number, r: any) => acc + Number(r?.amount || 0), 0)
          : 0
        const grand = Number(row?.grand_total || 0)
        const totalPaid = Math.max(0, Math.min(grand, paidTotal))
        const totalDue = Math.max(0, grand - totalPaid)
        return {
          ...row,
          hiddenFromList: Boolean(row?.payload?.hiddenFromList),
          voided: Boolean(row?.voided_flag),
          total_paid: totalPaid,
          total_due: totalDue,
        }
      })
    }

    // Summary for dashboard cards and list header
    let summaryQuery = supabase.from(INVOICES_TABLE).select(LIST_INVOICE_SELECT, { count: "exact" }).limit(1000)
      .or("payload->>hiddenFromList.is.null,payload->>hiddenFromList.eq.false")
    if (q) summaryQuery = summaryQuery.ilike("client_name", `%${q}%`)
    if (scope === "project") {
      summaryQuery = summaryQuery.or("payload->>dashboardScope.eq.project,payload->>dashboardScope.is.null")
    } else if (scope === "main") {
      summaryQuery = summaryQuery.or("payload->>dashboardScope.eq.main,payload->>dashboardScope.is.null")
    }
    if (documentKind) {
      summaryQuery = summaryQuery.or(`payload->>documentKind.eq.${documentKind}`)
    } else {
      summaryQuery = summaryQuery.or(
        "payload->>documentKind.is.null,payload->>documentKind.eq.invoice,payload->>documentKind.eq.quotation"
      )
    }
    if (year) summaryQuery = summaryQuery.or(projectYearOrFilter(year))
    const summaryResult = await summaryQuery
    const summaryRows = (summaryResult.data || []).map((row: any) => withSlimPayload(row)).filter((row: any) => !year || recordInProjectYear(row, year))
    const totalAmount = summaryRows.reduce((sum: number, row: any) => sum + Number(row.grand_total || 0), 0)
    const totalCount = year ? summaryRows.length : summaryResult.count || summaryRows.length
    const totalPaid = summaryRows.reduce((sum: number, row: any) => {
      const records = row?.payload?.payments?.records
      if (!Array.isArray(records)) return sum
      const rowPaid = records.reduce((acc: number, r: any) => acc + Number(r?.amount || 0), 0)
      return sum + rowPaid
    }, 0)
    const totalDue = Math.max(0, totalAmount - totalPaid)

    const body = {
      success: true,
      invoices,
      summary: {
        totalCount,
        totalAmount,
        totalPaid,
        totalDue,
      },
    }
    writeInvoiceCache(invoiceCacheKey(request.nextUrl), body)
    return reply(body)
  } catch (error: any) {
    return NextResponse.json(
      { error: "Internal server error", details: error?.message || "Unknown error" },
      { status: 500 }
    )
  }
})
