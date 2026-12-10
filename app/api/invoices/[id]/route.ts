import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { withAdmin } from "@/lib/route"
import { isAutoCategoryReference, referenceMatchesCategory } from "@/lib/project-reference"
import { DOCUMENT_NUMBER_PATTERN, referenceForCategory } from "@/lib/invoice-sequence"
import { clearInvoiceReadCache } from "@/lib/invoice-read-cache"
import { withoutPayments } from "@/lib/invoice-row"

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
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-11-27"),
      amount: z.coerce.number().positive().max(100_000_000_000),
      note: z.string().max(300).optional(),
    })
    .optional(),
  removePaymentRecordId: z.string().max(80).optional(),
  hiddenFromList: z.boolean().optional(),
  /** the client confirmed the invoice (otherwise it is only prepared) */
  confirmed: z.boolean().optional(),
  projectCategory: z.enum(["fyp", "side", "research", ""]).optional(),
})

export const GET = withAdmin<{ id: string }>(async ({ db, params, profile }) => {
  try {
    const { id } = params
    if (!UUID.test(id)) return NextResponse.json({ error: "Invoice not found" }, { status: 404 })
    const supabase = db

    const { data, error } = await supabase.from(INVOICES_TABLE).select("*").eq("id", id).single()
    if (error) return NextResponse.json({ error: "Invoice not found", details: error.message }, { status: 404 })
    const body = { success: true, invoice: data }
    return NextResponse.json(profile.role === "owner" ? body : withoutPayments(body)) // staff: no payment records
  } catch (error: any) {
    return NextResponse.json({ error: "Internal server error", details: error?.message || "Unknown error" }, { status: 500 })
  }
})

export const PATCH = withAdmin<{ id: string }>(async ({ request, db, params, user, profile, audit }) => {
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
    // payments are money history: only owners record or remove them
    if (profile.role !== "owner" && (patch.paymentEntry || patch.removePaymentRecordId || patch.paymentNote !== undefined)) {
      return NextResponse.json({ error: "Only an owner can record or change payments." }, { status: 403 })
    }

    const { data: current, error: currentError } = await supabase
      .from(INVOICES_TABLE)
      .select("payload, grand_total, invoice_number, client_name")
      .eq("id", id)
      .single()
    if (currentError) return NextResponse.json({ error: "Invoice not found", details: currentError.message }, { status: 404 })

    const currentPayload = (current?.payload || {}) as Record<string, any>
    if (currentPayload.voided) return NextResponse.json({ error: "This document is void and can no longer be changed." }, { status: 409 })

    // payments live in document_payments (one row each); the document's list is rebuilt from it by the
    // database, so two people recording payments at the same time never overwrite each other
    if (patch.paymentEntry) {
      const { error: payErr } = await supabase.from("document_payments").insert({ invoice_id: id, amount: patch.paymentEntry.amount, paid_on: patch.paymentEntry.date, note: patch.paymentEntry.note || null, created_by: user.id })
      if (payErr) return NextResponse.json({ error: "Could not record the payment", details: payErr.message }, { status: 500 })
    }
    if (patch.removePaymentRecordId) {
      const rid = String(patch.removePaymentRecordId)
      const byLegacy = await supabase.from("document_payments").delete().eq("invoice_id", id).eq("legacy_id", rid).select("id")
      if (!byLegacy.data?.length && /^[0-9a-f-]{36}$/i.test(rid)) await supabase.from("document_payments").delete().eq("invoice_id", id).eq("id", rid)
    }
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
      ...(patch.confirmed !== undefined ? { confirmed: patch.confirmed, confirmedAt: patch.confirmed ? new Date().toISOString() : null, confirmedBy: patch.confirmed ? user.id : null } : {}),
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
    if (patch.invoiceNumber !== undefined) {
      const number = patch.invoiceNumber.trim()
      if (!DOCUMENT_NUMBER_PATTERN.test(number)) return NextResponse.json({ error: "Use only letters, numbers and - / _ . in the number (3 to 60 characters)." }, { status: 400 })
      update.invoice_number = number
      ;(nextPayload as Record<string, unknown>).invoiceNumber = number
    }
    if (patch.clientName !== undefined) update.client_name = patch.clientName.trim()
    if (patch.issueDate !== undefined) update.issue_date = patch.issueDate || null
    if (patch.dueDate !== undefined) update.due_date = patch.dueDate || null
    if (patch.grandTotal !== undefined) update.grand_total = patch.grandTotal

    const { data, error } = await supabase.from(INVOICES_TABLE).update(update).eq("id", id).select("*").single()
    if (error?.code === "23505") return NextResponse.json({ error: `${update.invoice_number} is already used by another document. Choose a different number.` }, { status: 409 })
    if (error) return NextResponse.json({ error: "Failed to update invoice", details: error.message }, { status: 500 })
    await audit(patch.paymentEntry ? "DOCUMENT_PAYMENT_RECORDED" : patch.removePaymentRecordId ? "DOCUMENT_PAYMENT_REMOVED" : patch.confirmed !== undefined ? (patch.confirmed ? "DOCUMENT_CONFIRMED" : "DOCUMENT_UNCONFIRMED") : "DOCUMENT_UPDATED", { resourceType: "invoice", resourceId: id, number: data?.invoice_number, fields: Object.keys(patch), ...(patch.paymentEntry ? { amount: patch.paymentEntry.amount } : {}) })
    clearInvoiceReadCache()
    const body = { success: true, invoice: data }
    return NextResponse.json(profile.role === "owner" ? body : withoutPayments(body)) // staff: no payment records
  } catch (error: any) {
    return NextResponse.json({ error: "Internal server error", details: error?.message || "Unknown error" }, { status: 500 })
  }
})

/**
 * DELETE /api/invoices/[id]?erase=1 -> delete the document for good (owner only). Refused while it has
 * payments recorded: remove them on its Payments page first, so no money record is lost.
 * DELETE /api/invoices/[id] -> VOID the document (never erased). It stays in the records marked void,
 * keeps its number (no gaps in the sequence), stops counting in totals and can no longer be edited.
 */
export const DELETE = withAdmin<{ id: string }>(async ({ db, params, user, audit, request }) => {
  try {
    const { id } = params
    if (!UUID.test(id)) return NextResponse.json({ error: "Invoice not found" }, { status: 404 })
    const supabase = db
    const reason = String(request.nextUrl.searchParams.get("reason") || "").trim().slice(0, 200)

    if (request.nextUrl.searchParams.get("erase") === "1") {
      const { data: doc } = await supabase.from(INVOICES_TABLE).select("invoice_number, client_name, grand_total, document_kind, dashboard_scope").eq("id", id).maybeSingle()
      if (!doc) return NextResponse.json({ error: "Document not found" }, { status: 404 })
      const { count } = await supabase.from("document_payments").select("id", { count: "exact", head: true }).eq("invoice_id", id)
      if (count) return NextResponse.json({ error: `${doc.invoice_number || "This invoice"} has ${count} payment${count === 1 ? "" : "s"} recorded. Remove them on its Payments page first, then delete it.` }, { status: 409 })
      const { error } = await supabase.from(INVOICES_TABLE).delete().eq("id", id)
      if (error) return NextResponse.json({ error: "Failed to delete the document", details: error.message }, { status: 500 })
      await audit("DOCUMENT_DELETED", { resourceType: "invoice", resourceId: id, number: doc.invoice_number, client: doc.client_name, total: doc.grand_total, kind: doc.document_kind, scope: doc.dashboard_scope })
      clearInvoiceReadCache()
      return NextResponse.json({ success: true, deleted: true })
    }

    const { data: doc } = await supabase.from(INVOICES_TABLE).select("invoice_number, client_name, grand_total, payload").eq("id", id).maybeSingle()
    if (!doc) return NextResponse.json({ error: "Invoice not found" }, { status: 404 })
    const payload = (doc.payload || {}) as Record<string, any>
    if (payload.voided) return NextResponse.json({ success: true, alreadyVoid: true })
    const now = new Date().toISOString()
    const { error } = await supabase
      .from(INVOICES_TABLE)
      .update({ payload: { ...payload, voided: true, voidedAt: now, voidedBy: user.id, voidReason: reason || null, hiddenFromList: true }, updated_at: now })
      .eq("id", id)
    if (error) return NextResponse.json({ error: "Failed to void the document", details: error.message }, { status: 500 })

    await audit("DOCUMENT_VOIDED", { resourceType: "invoice", resourceId: id, number: doc.invoice_number, client: doc.client_name, total: doc.grand_total, reason: reason || null })
    clearInvoiceReadCache()
    return NextResponse.json({ success: true })
  } catch (error: any) {
    return NextResponse.json({ error: "Internal server error", details: error?.message || "Unknown error" }, { status: 500 })
  }
})

