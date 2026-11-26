"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { useTheme } from "@/hooks/use-theme"
import { useCurrency } from "@/contexts/currency-context"
import { useProjectYear } from "@/contexts/project-year-context"
import { readSessionCache, writeSessionCache } from "@/lib/session-read-cache"

type SavedInvoice = {
  id: string
  invoice_number: string
  client_name: string
  issue_date: string | null
  due_date: string | null
  currency: string
  grand_total: number
  total_paid?: number
  total_due?: number
  created_at: string
  hiddenFromList?: boolean
}

type InvoiceResponse = {
  success: boolean
  invoices: SavedInvoice[]
  summary?: {
    totalCount: number
    totalAmount: number
    totalPaid?: number
    totalDue?: number
  }
}

function fmtDate(v: string | null): string {
  if (!v) return "—"
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return v
  return d.toLocaleDateString("en-GB")
}

export default function InvoiceClientsListPage({
  dashboardScope = "main",
  studioBasePath = "/invoices",
  listBasePath = "/invoices/list",
  documentKind,
  showPaymentsAction = true,
}: {
  dashboardScope?: "main" | "project"
  studioBasePath?: string
  listBasePath?: string
  documentKind?: "invoice" | "quotation" | "delivery_note" | "technical_report"
  showPaymentsAction?: boolean
}) {
  const { themeClasses } = useTheme()
  const { formatPrice } = useCurrency()
  const projectYear = useProjectYear()
  const selectedYear = dashboardScope === "project" ? projectYear?.year : undefined
  const [query, setQuery] = useState("")
  const [invoices, setInvoices] = useState<SavedInvoice[]>([])
  const [loading, setLoading] = useState(true)
  const showLoading = loading && invoices.length === 0
  const [error, setError] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [hidingId, setHidingId] = useState<string | null>(null)
  const [reloadTick, setReloadTick] = useState(0)
  const [summary, setSummary] = useState<{ totalCount: number; totalAmount: number; totalPaid: number; totalDue: number }>({
    totalCount: 0,
    totalAmount: 0,
    totalPaid: 0,
    totalDue: 0,
  })

  useEffect(() => {
    const ctrl = new AbortController()
    const t = window.setTimeout(async () => {
      const cacheKey = `invoice-list:${dashboardScope}:${documentKind || "all"}:${selectedYear || "all"}:${query.trim()}`
      const cached = readSessionCache<InvoiceResponse>(cacheKey)
      if (cached?.success) {
        setInvoices(Array.isArray(cached.invoices) ? cached.invoices : [])
        setSummary({
          totalCount: Number(cached.summary?.totalCount || 0),
          totalAmount: Number(cached.summary?.totalAmount || 0),
          totalPaid: Number(cached.summary?.totalPaid || 0),
          totalDue: Number(cached.summary?.totalDue || 0),
        })
        setLoading(false)
      } else if (invoices.length === 0) {
        setLoading(true)
      }
      setError(null)
      try {
        const sourceScope = dashboardScope === "project" ? "project" : "main"
        const docKindQs = documentKind ? `&documentKind=${encodeURIComponent(documentKind)}` : ""
        const yearQs = selectedYear ? `&year=${selectedYear}` : ""
        const qs = query.trim()
          ? `?clientName=${encodeURIComponent(query.trim())}&limit=200&scope=${sourceScope}${docKindQs}${yearQs}`
          : `?limit=200&scope=${sourceScope}${docKindQs}${yearQs}`
        const res = await fetch(`/api/invoices${qs}`, {
          cache: "no-store",
          credentials: "include",
          signal: ctrl.signal,
        })
        const data: InvoiceResponse = await res.json()
        if (!res.ok || !data.success) {
          throw new Error("Failed to load invoices list")
        }
        setInvoices(Array.isArray(data.invoices) ? data.invoices : [])
        const nextSummary = {
          totalCount: Number(data.summary?.totalCount || 0),
          totalAmount: Number(data.summary?.totalAmount || 0),
          totalPaid: Number(data.summary?.totalPaid || 0),
          totalDue: Number(data.summary?.totalDue || 0),
        }
        setSummary(nextSummary)
        writeSessionCache(cacheKey, { ...data, invoices: Array.isArray(data.invoices) ? data.invoices : [], summary: nextSummary })
      } catch (e) {
        if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : "Failed to load invoices.")
      } finally {
        if (!ctrl.signal.aborted) setLoading(false)
      }
    }, query.trim() ? 250 : 0)
    return () => {
      ctrl.abort()
      window.clearTimeout(t)
    }
  }, [query, reloadTick, dashboardScope, documentKind, selectedYear]) // eslint-disable-line react-hooks/exhaustive-deps -- runs on mount / when the listed values change, on purpose (adding the functions would re-run it every render)

  const deleteInvoice = async (invoiceId: string, invoiceNumber: string) => {
    const ok = window.confirm(`Delete invoice ${invoiceNumber || invoiceId}? This cannot be undone.`)
    if (!ok) return
    setDeletingId(invoiceId)
    setError(null)
    try {
      const res = await fetch(`/api/invoices/${invoiceId}`, {
        method: "DELETE",
        credentials: "include",
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Failed to delete invoice")
      }
      setReloadTick((n) => n + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete invoice.")
    } finally {
      setDeletingId(null)
    }
  }

  const hideInvoiceFromList = async (invoiceId: string, checked: boolean) => {
    setHidingId(invoiceId)
    setError(null)
    try {
      const res = await fetch(`/api/invoices/${invoiceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ hiddenFromList: checked }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Failed to hide invoice")
      }
      const current = invoices.find((inv) => inv.id === invoiceId)
      setInvoices((prev) => prev.map((inv) => (inv.id === invoiceId ? { ...inv, hiddenFromList: checked } : inv)))
      if (current) {
        const amount = Number(current.grand_total || 0)
        const paid = Number(current.total_paid || 0)
        const due = Number(current.total_due || Math.max(0, amount - paid))
        const delta = checked ? -1 : 1
        setSummary((prev) => ({
          totalCount: Math.max(0, prev.totalCount + delta),
          totalAmount: Math.max(0, prev.totalAmount + delta * amount),
          totalPaid: Math.max(0, prev.totalPaid + delta * paid),
          totalDue: Math.max(0, prev.totalDue + delta * due),
        }))
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to hide invoice.")
    } finally {
      setHidingId(null)
    }
  }

  const printSignOffSheet = () => {
    const names: string[] = []
    const seen = new Set<string>()
    for (const inv of invoices) {
      if (inv.hiddenFromList) continue
      const name = String(inv.client_name || "").trim()
      if (!name) continue
      const key = name.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      names.push(name)
    }
    names.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }))
    const escape = (s: string) =>
      s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
    const rows = names
      .map(
        (name, i) =>
          `<tr>
            <td class="sn">${111 + i}</td>
            <td class="name">${escape(name)}</td>
            <td></td>
            <td></td>
            <td></td>
            <td></td>
          </tr>`
      )
      .join("")
    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Project completion sign-off</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; }
    h1 { margin: 0; font-size: 16px; text-align: center; }
    p.sub { margin: 2px 0 10px; text-align: center; font-size: 11px; color: #334155; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    th, td { border: 1px solid #0f172a; padding: 6px 8px; font-size: 11px; }
    th { background: #0f172a; color: #fff; text-transform: uppercase; letter-spacing: 0.04em; }
    td { height: 28px; }
    td.sn { width: 36px; text-align: center; }
    td.name { width: 28%; }
  </style>
</head>
<body>
  <h1>HONIC COMPANY LIMITED</h1>
  <p class="sub"><strong>BATCH 4</strong></p>
  <p class="sub">Project Dashboard — Unhidden customers &nbsp;|&nbsp; ${new Date().toLocaleDateString("en-GB")} &nbsp;|&nbsp; Numbers start at 111</p>
  <p class="sub"><strong>PROJECT COMPLETE / SEEN / CNFM / SIGNATURE</strong></p>
  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Customer name</th>
        <th>Project complete</th>
        <th>Seen</th>
        <th>CNFM</th>
        <th>Signature</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
</body>
</html>`
    const w = window.open("", "_blank")
    if (!w) return
    w.document.open()
    w.document.write(html)
    w.document.close()
    w.focus()
    w.print()
  }

  const isDeliveryNote = documentKind === "delivery_note"
  const isTechnicalReport = documentKind === "technical_report"
  const listTitle = isTechnicalReport
    ? "Saved Technical Reports"
    : isDeliveryNote
      ? "Saved Delivery Notes"
      : "Saved Invoices"
  const backLabel = isTechnicalReport
    ? "Back to Technical Report Studio"
    : isDeliveryNote
      ? "Back to Delivery Note Studio"
      : "Back to Invoice Studio"
  const numberColLabel = isTechnicalReport ? "Report #" : isDeliveryNote ? "Note #" : "Invoice #"

  return (
    <div className={cn("space-y-6", themeClasses.mainText)}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{listTitle}</h1>
          <p className={cn("mt-1 text-sm", themeClasses.textNeutralSecondary)}>
            View {isTechnicalReport ? "technical reports" : isDeliveryNote ? "delivery notes" : "invoices"} by client name
            {isTechnicalReport ? "." : " and total amounts."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {dashboardScope === "project" && !isDeliveryNote && !isTechnicalReport ? (
            <Button type="button" variant="outline" onClick={printSignOffSheet} disabled={loading || invoices.length === 0}>
              PDF: Project complete / Seen / CNFM
            </Button>
          ) : null}
          <Button asChild variant="outline">
            <Link href={studioBasePath}>{backLabel}</Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <Card className={cn(themeClasses.cardBg, themeClasses.cardBorder)}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">
              {isTechnicalReport ? "Total reports" : isDeliveryNote ? "Total delivery notes" : "Total invoices"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">{summary.totalCount}</CardContent>
        </Card>
        {!isDeliveryNote && !isTechnicalReport ? (
        <>
        <Card className={cn(themeClasses.cardBg, themeClasses.cardBorder)}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Total invoice amount</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">{formatPrice(summary.totalAmount)}</CardContent>
        </Card>
        <Card className={cn(themeClasses.cardBg, themeClasses.cardBorder)}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Payment made (paid)</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">{formatPrice(summary.totalPaid)}</CardContent>
        </Card>
        <Card className={cn(themeClasses.cardBg, themeClasses.cardBorder)}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Total due</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">{formatPrice(summary.totalDue)}</CardContent>
        </Card>
        </>
        ) : (
        <Card className={cn(themeClasses.cardBg, themeClasses.cardBorder, "md:col-span-3")}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">
              {isTechnicalReport ? "About technical reports" : "About delivery notes"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {isTechnicalReport
              ? "Technical reports cover diagnostics and repair plans. Parts and costs go in a separate proforma invoice."
              : "Delivery notes list shipped items and quantities only — not prices or payments."}
          </CardContent>
        </Card>
        )}
      </div>

      <Card className={cn(themeClasses.cardBg, themeClasses.cardBorder)}>
        <CardHeader>
          <CardTitle className="text-base">Filter by client</CardTitle>
        </CardHeader>
        <CardContent>
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search client name..."
          />
        </CardContent>
      </Card>

      <Card className={cn(themeClasses.cardBg, themeClasses.cardBorder)}>
        <CardContent className="pt-6">
          {showLoading ? (
            <p className={cn("text-sm", themeClasses.textNeutralSecondary)}>Loading invoices...</p>
          ) : error ? (
            <p className="text-sm text-red-600">{error}</p>
          ) : invoices.length === 0 ? (
            <p className={cn("text-sm", themeClasses.textNeutralSecondary)}>No invoices found.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="px-3 py-2 text-left">{numberColLabel}</th>
                    <th className="px-3 py-2 text-left">Client</th>
                    <th className="px-3 py-2 text-left">{isDeliveryNote ? "Note date" : "Issue"}</th>
                    <th className="px-3 py-2 text-left">{isDeliveryNote ? "Delivery date" : "Due"}</th>
                    {!isDeliveryNote ? <th className="px-3 py-2 text-right">Amount</th> : null}
                    {!isDeliveryNote ? <th className="px-3 py-2 text-right">Paid</th> : null}
                    <th className="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((inv) => (
                    <tr key={inv.id} className={cn("border-b", inv.hiddenFromList && "bg-muted/40 opacity-60")}>
                      <td className="px-3 py-2 font-medium">{inv.invoice_number || "—"}</td>
                      <td className="px-3 py-2">{inv.client_name}</td>
                      <td className="px-3 py-2">{fmtDate(inv.issue_date)}</td>
                      <td className="px-3 py-2">{fmtDate(inv.due_date)}</td>
                      {!isDeliveryNote ? <td className="px-3 py-2 text-right">{formatPrice(Number(inv.grand_total || 0))}</td> : null}
                      {!isDeliveryNote ? <td className="px-3 py-2 text-right">{formatPrice(Number(inv.total_paid || 0))}</td> : null}
                      <td className="px-3 py-2 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <label className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                            <input
                              type="checkbox"
                              checked={Boolean(inv.hiddenFromList)}
                              disabled={hidingId === inv.id}
                              onChange={(e) => hideInvoiceFromList(inv.id, e.target.checked)}
                            />
                            {hidingId === inv.id ? "Saving..." : "Hide"}
                          </label>
                          {inv.hiddenFromList ? (
                            <>
                              <Button size="sm" variant="outline" disabled>Preview</Button>
                              <Button size="sm" variant="outline" disabled>Edit</Button>
                              {showPaymentsAction ? <Button size="sm" disabled>Payments</Button> : null}
                            </>
                          ) : (
                            <>
                              <Button asChild size="sm" variant="outline">
                                <Link href={`${studioBasePath}?invoiceId=${inv.id}&mode=preview`}>Preview</Link>
                              </Button>
                              <Button asChild size="sm" variant="outline">
                                <Link href={`${studioBasePath}?invoiceId=${inv.id}&mode=edit`}>Edit</Link>
                              </Button>
                              {showPaymentsAction ? (
                                <Button asChild size="sm">
                                  <Link href={`${listBasePath}/${inv.id}?scope=${dashboardScope}`}>Payments</Link>
                                </Button>
                              ) : null}
                            </>
                          )}
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={deletingId === inv.id || Boolean(inv.hiddenFromList)}
                            onClick={() => deleteInvoice(inv.id, inv.invoice_number)}
                          >
                            {deletingId === inv.id ? "Deleting..." : "Delete"}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
