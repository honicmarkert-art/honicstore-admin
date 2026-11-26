import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { withAdmin } from "@/lib/route"
import { isAutoCategoryReference, referenceMatchesCategory } from "@/lib/project-reference"
import { referenceForCategory } from "@/lib/invoice-sequence"
import { clearInvoiceReadCache } from "@/lib/invoice-read-cache"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
const INVOICES_TABLE = "invoices"
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const patchSchema = z.object({
  invoiceNumber: z.string().optional(),
  clientName: z.string().optional(),
  issueDate: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  grandTotal: z.coerce.number().nonnegative().optional(),
  paymentNote: z.string().optional(),
  paymentEntry: z
    .object({
      date: z.string().min(1),
      amount: z.coerce.number().positive(),
      note: z.string().optional(),
    })
    .optional(),
  removePaymentRecordId: z.string().optional(),
  hiddenFromList: z.boolean().optional(),
  projectCategory: z.enum(["fyp", "side", "research", ""]).optional(),
})

export const GET = withAdmin<{ id: string }>(async ({ db, params }) => {
  try {
    const { id } = params
    if (!UUID.test(id)) return NextResponse.json({ error: "Invoice not found" }, { status: 404 })
    const supabase = db

    const { data, error } = await supabase.from(INVOICES_TABLE).select("*").eq("id", id).single()
    if (error) return NextResponse.json({ error: "Invoice not found", details: error.message }, { status: 404 })
    return NextResponse.json({ success: true, invoice: data })
  } catch (error: any) {
    return NextResponse.json({ error: "Internal server error", details: error?.message || "Unknown error" }, { status: 500 })
  }
})

export const PATCH = withAdmin<{ id: string }>(async ({ request, db, params, audit }) => {
  try {
    const { id } = params
    if (!UUID.test(id)) return NextResponse.json({ error: "Invoice not found" }, { status: 404 })
    const supabase = db

    const raw = await request.json()
    const parsed = patchSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid payload", details: parsed.error.issues.map((i) => i.message).join(", ") }, { status: 400 })
    }
    const patch = parsed.data

    const { data: current, error: currentError } = await supabase
      .from(INVOICES_TABLE)
      .select("payload, grand_total, invoice_number, client_name")
      .eq("id", id)
      .single()
    if (currentError) return NextResponse.json({ error: "Invoice not found", details: currentError.message }, { status: 404 })

    const currentPayload = (current?.payload || {}) as Record<string, any>
    const payments = currentPayload.payments || { records: [], note: "" }
    const records = Array.isArray(payments.records) ? payments.records : []
    if (patch.paymentEntry) {
      records.push({
        id: `${Date.now()}-${records.length}`,
        date: patch.paymentEntry.date,
        amount: patch.paymentEntry.amount,
        note: patch.paymentEntry.note || "",
      })
    }
    const nextRecords = patch.removePaymentRecordId
      ? records.filter((r: any) => String(r?.id || "") !== String(patch.removePaymentRecordId))
      : records
    const nextPayload = {
      ...currentPayload,
      invoiceNumber: patch.invoiceNumber ?? currentPayload.invoiceNumber,
      clientName: patch.clientName ?? currentPayload.clientName,
      issueDate: patch.issueDate ?? currentPayload.issueDate,
      dueDate: patch.dueDate ?? currentPayload.dueDate,
      totals: {
        ...(currentPayload.totals || {}),
        grandTotal: patch.grandTotal ?? currentPayload?.totals?.grandTotal ?? current?.grand_total ?? 0,
      },
      payments: {
        records: nextRecords,
        note: patch.paymentNote ?? payments.note ?? "",
      },
      ...(patch.hiddenFromList !== undefined ? { hiddenFromList: patch.hiddenFromList } : {}),
      ...(patch.projectCategory !== undefined ? { projectCategory: patch.projectCategory } : {}),
    }
    if (patch.projectCategory && ["fyp", "side", "research"].includes(patch.projectCategory)) {
      const currentReference = String(currentPayload.referenceNumber || "")
      const keepCurrent = currentReference && (!isAutoCategoryReference(currentReference) || referenceMatchesCategory(currentReference, patch.projectCategory))
      if (!keepCurrent) {
        ;(nextPayload as Record<string, unknown>).referenceNumber = await referenceForCategory(supabase, patch.projectCategory, "")
      }
    }

    const update: Record<string, any> = {
      payload: nextPayload,
      updated_at: new Date().toISOString(),
    }
    if (patch.invoiceNumber !== undefined) update.invoice_number = patch.invoiceNumber
    if (patch.clientName !== undefined) update.client_name = patch.clientName.trim()
    if (patch.issueDate !== undefined) update.issue_date = patch.issueDate || null
    if (patch.dueDate !== undefined) update.due_date = patch.dueDate || null
    if (patch.grandTotal !== undefined) update.grand_total = patch.grandTotal

    const { data, error } = await supabase.from(INVOICES_TABLE).update(update).eq("id", id).select("*").single()
    if (error) return NextResponse.json({ error: "Failed to update invoice", details: error.message }, { status: 500 })
    await audit(patch.paymentEntry ? "DOCUMENT_PAYMENT_RECORDED" : patch.removePaymentRecordId ? "DOCUMENT_PAYMENT_REMOVED" : "DOCUMENT_UPDATED", { resourceType: "invoice", resourceId: id, number: data?.invoice_number, fields: Object.keys(patch), ...(patch.paymentEntry ? { amount: patch.paymentEntry.amount } : {}) })
    clearInvoiceReadCache()
    return NextResponse.json({ success: true, invoice: data })
  } catch (error: any) {
    return NextResponse.json({ error: "Internal server error", details: error?.message || "Unknown error" }, { status: 500 })
  }
})

export const DELETE = withAdmin<{ id: string }>(async ({ db, params, audit }) => {
  try {
    const { id } = params
    if (!UUID.test(id)) return NextResponse.json({ error: "Invoice not found" }, { status: 404 })
    const supabase = db

    const { data: gone } = await supabase.from(INVOICES_TABLE).select("invoice_number, client_name, grand_total").eq("id", id).maybeSingle()
    const { error } = await supabase.from(INVOICES_TABLE).delete().eq("id", id)
    if (error) return NextResponse.json({ error: "Failed to delete invoice", details: error.message }, { status: 500 })

    await audit("DOCUMENT_DELETED", { resourceType: "invoice", resourceId: id, number: gone?.invoice_number, client: gone?.client_name, total: gone?.grand_total })
    clearInvoiceReadCache()
    return NextResponse.json({ success: true })
  } catch (error: any) {
    return NextResponse.json({ error: "Internal server error", details: error?.message || "Unknown error" }, { status: 500 })
  }
})

