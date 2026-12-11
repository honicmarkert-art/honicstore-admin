"use client"

import { toPrivateAssetUrl } from "@/lib/private-assets"
import {
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { ArrowLeft, FileDown, ImagePlus, Pencil, Plus, Printer, Trash2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { useTheme } from "@/hooks/use-theme"
import { useToast } from "@/hooks/use-toast"
import {
  TSP_XRAY_PSU_REPORT,
  STAMP_PUBLIC_URL,
  SIGNATURE_PUBLIC_URL,
  type ReportSection,
  type TechnicalReportDefaults,
} from "@/lib/technical-report-defaults"

/** Report header: company, then the tagline, then the department (same as invoices) */
const COMPANY_TAGLINE = "Engineering & Technologies"
const REPORT_DEPARTMENT = "Honic Market"

const INV = {
  blue: "#184a96",
  lineGray: "#cbd5e1",
  ink: "#0f172a",
  muted: "#64748b",
}

const LOGO_STORAGE_KEY = "invoice-brand-logo"
const STAMP_STORAGE_KEY = "invoice-company-stamp"
const SIGNATURE_STORAGE_KEY = "invoice-digital-signature"

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

/** Convert **bold** and *italic* markers to HTML (after escaping). */
function convertInlineMarkupToHtml(text: string): string {
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
}

/** Convert **bold** and *italic* markers to React nodes for live preview. */
function renderInlineMarkup(text: string): ReactNode {
  if (!text) return "—"
  const nodes: ReactNode[] = []
  const re = /(\*\*(.+?)\*\*|\*(.+?)\*)/g
  let last = 0
  let match: RegExpExecArray | null
  let key = 0
  while ((match = re.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index))
    if (match[2] != null) {
      nodes.push(<strong key={`b-${key++}`}>{match[2]}</strong>)
    } else if (match[3] != null) {
      nodes.push(<em key={`i-${key++}`}>{match[3]}</em>)
    }
    last = match.index + match[0].length
  }
  if (last < text.length) nodes.push(text.slice(last))
  return nodes.length ? nodes : text
}

function wrapSelectionMarkup(
  value: string,
  start: number,
  end: number,
  marker: "**" | "*",
  emptyLabel: string
): { next: string; caretStart: number; caretEnd: number } {
  const selected = value.slice(start, end)
  const wrapped = `${marker}${selected || emptyLabel}${marker}`
  const next = `${value.slice(0, start)}${wrapped}${value.slice(end)}`
  const caretStart = start + marker.length
  const caretEnd = start + wrapped.length - marker.length
  return { next, caretStart, caretEnd }
}

function formatLongDate(iso: string): string {
  if (!iso) return "—"
  const d = new Date(`${iso}T12:00:00`)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
}

function newSection(index: number): ReportSection {
  return {
    id: `sec-${Date.now()}-${index}`,
    title: `${index}. New section`,
    body: "",
    status: "",
  }
}

/** Editing right on the document: text looks like the printed page and turns into a field when clicked. */
const editable =
  "rounded-[3px] outline-none transition hover:bg-amber-50 hover:ring-1 hover:ring-amber-200 focus:bg-amber-50 focus:ring-2 focus:ring-amber-300 print:hover:bg-transparent print:hover:ring-0"

/** One line of text. `inline` sizes the field to its text (for words inside a sentence). */
function DocText({
  value, onChange, edit, className, placeholder, fallback = "—", inline = false, type = "text", label,
}: {
  value: string; onChange: (v: string) => void; edit: boolean; className?: string; placeholder?: string
  fallback?: string; inline?: boolean; type?: "text" | "date"; label: string
}) {
  if (!edit) return <>{value || fallback}</>
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder || label}
      aria-label={label}
      title={`${label} (click to change)`}
      size={inline ? Math.max(4, (value || placeholder || label).length + 1) : undefined}
      className={cn(editable, "-mx-1 bg-transparent px-1 placeholder:font-normal placeholder:italic placeholder:text-slate-400", inline ? "max-w-full" : "block w-[calc(100%+0.5rem)]", className)}
    />
  )
}

/** Several lines. Shows the formatted text (bold / italic); click it to type. Ctrl+B bold, Ctrl+I italic. */
function DocArea({
  value, onChange, edit, className, placeholder, label, markup = true, onKeyDown,
}: {
  value: string; onChange: (v: string) => void; edit: boolean; className?: string; placeholder?: string; label: string
  markup?: boolean; onKeyDown?: (e: KeyboardEvent<HTMLTextAreaElement>) => void
}) {
  const [typing, setTyping] = useState(false)
  const shown = markup ? renderInlineMarkup(value || "—") : value || "—"
  if (!edit) return <div className={className}>{shown}</div>
  if (!typing) {
    return (
      <div
        role="textbox"
        tabIndex={0}
        aria-label={label}
        title={`${label} (click to change)`}
        onClick={() => setTyping(true)}
        onFocus={() => setTyping(true)}
        className={cn(editable, "-mx-1 cursor-text px-1", className)}
      >
        {value ? shown : <span className="italic text-slate-400">{placeholder || label}</span>}
      </div>
    )
  }
  return (
    <textarea
      autoFocus
      value={value}
      aria-label={label}
      placeholder={placeholder || label}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      onBlur={() => setTyping(false)}
      rows={Math.max(2, value.split("\n").length + 1)}
      className={cn(editable, "-mx-1 block w-[calc(100%+0.5rem)] resize-none bg-amber-50 px-1 [field-sizing:content] ring-2 ring-amber-300", className)}
    />
  )
}

/** A picture on the document (logo, signature, stamp): click to change it, × to take it off. */
function DocImage({
  src, edit, onPick, onClear, className, label, emptyClassName,
}: {
  src: string; edit: boolean; onPick: () => void; onClear: () => void; className: string; label: string; emptyClassName?: string
}) {
  if (!edit) return src ? <img src={src} alt="" className={className} /> : null
  return (
    <span className={cn("group relative inline-block print:hidden", src && "print:inline-block")}>
      <button type="button" onClick={onPick} title={src ? `Change ${label.toLowerCase()}` : `Add ${label.toLowerCase()}`} className={cn("block rounded", editable)}>
        {src ? (
          <img src={src} alt={label} className={className} />
        ) : (
          <span className={cn("flex items-center justify-center gap-1 border border-dashed border-slate-300 px-3 py-2 text-[10px] font-semibold text-slate-400", emptyClassName)}>
            <ImagePlus className="h-3.5 w-3.5" /> {label}
          </span>
        )}
      </button>
      {src ? (
        <button type="button" onClick={onClear} aria-label={`Remove ${label.toLowerCase()}`} title={`Remove ${label.toLowerCase()}`}
          className="absolute -right-2 -top-2 hidden h-5 w-5 place-items-center rounded-full bg-slate-900 text-white shadow group-hover:grid print:!hidden">
          <X className="h-3 w-3" />
        </button>
      ) : null}
    </span>
  )
}


export default function TechnicalReportsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 p-6">
          <h1 className="text-3xl font-bold tracking-tight">Technical Report Studio</h1>
          <p className="text-sm text-muted-foreground">Loading studio…</p>
        </div>
      }
    >
      <TechnicalReportsStudio agreementMode={false} />
    </Suspense>
  )
}

export function TechnicalReportsStudio({ agreementMode = false }: { agreementMode?: boolean }) {
  const [isAgreement, setIsAgreement] = useState(agreementMode)
  const { themeClasses } = useTheme()
  const { toast } = useToast()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const savedId = searchParams.get("invoiceId") || searchParams.get("reportId")
  const mode = searchParams.get("mode")
  const isPreviewOnly = mode === "preview"
  const edit = !isPreviewOnly // the document itself is the editor

  const defaults = TSP_XRAY_PSU_REPORT
  const [reportNumber, setReportNumber] = useState(defaults.reportNumber)
  const [reportTitle, setReportTitle] = useState(defaults.reportTitle)
  const [documentRevision, setDocumentRevision] = useState(defaults.documentRevision)
  const [confidentiality, setConfidentiality] = useState(defaults.confidentiality)
  const [toName, setToName] = useState(defaults.toName)
  const [toAddress, setToAddress] = useState(defaults.toAddress)
  const [fromName, setFromName] = useState(defaults.fromName)
  const [fromEmail, setFromEmail] = useState(defaults.fromEmail)
  const [fromPhone, setFromPhone] = useState(defaults.fromPhone)
  const [companyWebsite, setCompanyWebsite] = useState(defaults.companyWebsite)
  const [companyTagline, setCompanyTagline] = useState(COMPANY_TAGLINE)
  const [fromDepartment, setFromDepartment] = useState(REPORT_DEPARTMENT)
  const [footerPhone, setFooterPhone] = useState(defaults.footerPhone)
  const [footerEmail, setFooterEmail] = useState(defaults.footerEmail)
  const [footerAddress, setFooterAddress] = useState(defaults.footerAddress)
  const [reportDate, setReportDate] = useState(defaults.reportDate)
  const [machineName, setMachineName] = useState(defaults.machineName)
  const [serialNumber, setSerialNumber] = useState(defaults.serialNumber)
  const [application, setApplication] = useState(defaults.application)
  const [subject, setSubject] = useState(defaults.subject)
  const [problemDescription, setProblemDescription] = useState(defaults.problemDescription)
  const [closureNote, setClosureNote] = useState(defaults.closureNote)
  const [preparedByName, setPreparedByName] = useState(defaults.preparedByName)
  const [preparedByTitle, setPreparedByTitle] = useState(defaults.preparedByTitle)
  const [sections, setSections] = useState<ReportSection[]>(defaults.sections)
  const [invoiceLogo, setInvoiceLogo] = useState("")
  const [stampImage, setStampImage] = useState(STAMP_PUBLIC_URL)
  const [signatureImage, setSignatureImage] = useState(SIGNATURE_PUBLIC_URL)
  const [isSaving, setIsSaving] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  const logoInputRef = useRef<HTMLInputElement | null>(null)
  const stampInputRef = useRef<HTMLInputElement | null>(null)
  const signatureInputRef = useRef<HTMLInputElement | null>(null)

  const websiteDisplay = companyWebsite.replace(/^https?:\/\//i, "").toLowerCase()
  const websiteHref = /^https?:\/\//i.test(companyWebsite.trim())
    ? companyWebsite.trim()
    : `https://${websiteDisplay}`

  useEffect(() => {
    if (savedId) return
    try {
      const savedLogo = localStorage.getItem(LOGO_STORAGE_KEY)
      if (savedLogo) setInvoiceLogo(savedLogo)
      const savedSig = localStorage.getItem(SIGNATURE_STORAGE_KEY)
      if (savedSig) setSignatureImage(toPrivateAssetUrl(savedSig))
      const savedStamp = localStorage.getItem(STAMP_STORAGE_KEY)
      if (savedStamp) setStampImage(toPrivateAssetUrl(savedStamp))
    } catch {
      // ignore
    }
  }, [savedId])

  useEffect(() => {
    if (!savedId) return
    let cancelled = false
    const load = async () => {
      setIsLoading(true)
      try {
        const res = await fetch(`/api/invoices/${savedId}`, { cache: "no-store", credentials: "include" })
        const data = await res.json()
        if (!res.ok || !data?.success) throw new Error(data?.error || "Failed to load report")
        if (cancelled) return
        const inv = data.invoice as any
        const p = inv?.payload || {}
        setIsAgreement(p.documentKind === "agreement" || agreementMode)
        setReportNumber(String(inv?.invoice_number || p.reportNumber || p.invoiceNumber || ""))
        setReportTitle(String(p.reportTitle || defaults.reportTitle))
        setDocumentRevision(String(p.documentRevision || defaults.documentRevision))
        setConfidentiality(String(p.confidentiality || defaults.confidentiality))
        setToName(String(inv?.client_name || p.toName || p.clientName || ""))
        setToAddress(String(p.toAddress || p.clientAddress || ""))
        setFromName(String(p.fromName || defaults.fromName))
        setFromEmail(String(p.fromEmail || defaults.fromEmail))
        setFromPhone(String(p.fromPhone || defaults.fromPhone))
        setCompanyWebsite(String(p.companyWebsite || defaults.companyWebsite))
        // the header: company, then the tagline, then the department (old tagline becomes the company tagline)
        const loadedTagline = String(p.companyTagline || "").trim()
        setCompanyTagline(!loadedTagline || /^engineering solutions and related technologies$/i.test(loadedTagline) ? COMPANY_TAGLINE : loadedTagline)
        setFromDepartment(typeof p.fromDepartment === "string" ? p.fromDepartment : REPORT_DEPARTMENT)
        setFooterPhone(String(p.footerPhone || defaults.footerPhone))
        setFooterEmail(String(p.footerEmail || defaults.footerEmail))
        setFooterAddress(String(p.footerAddress || defaults.footerAddress))
        setReportDate(String(inv?.issue_date || p.reportDate || p.issueDate || ""))
        setMachineName(String(p.machineName || ""))
        setSerialNumber(String(p.serialNumber || ""))
        setApplication(String(p.application || ""))
        setSubject(String(p.subject || ""))
        const problemFromLegacySection = Array.isArray(p.sections)
          ? p.sections.find((s: any) => String(s.title || "").toLowerCase().includes("problem description"))
          : null
        setProblemDescription(
          String(
            p.problemDescription ||
              problemFromLegacySection?.body ||
              defaults.problemDescription
          )
        )
        const legacyClosure = [p.attachmentNote, p.nextSteps].filter(Boolean).join("\n\n")
        setClosureNote(String(p.closureNote || legacyClosure || defaults.closureNote))
        setPreparedByName(String(p.preparedByName || p.signerName || defaults.preparedByName))
        setPreparedByTitle(String(p.preparedByTitle || p.signerTitle || defaults.preparedByTitle))
        if (Array.isArray(p.sections) && p.sections.length) {
          // Drop duplicated closing / problem sections if older drafts still contain them
          const filtered = p.sections.filter((s: any) => {
            const t = String(s.title || "").toLowerCase()
            return (
              !t.includes("commercial attachment") &&
              !t.includes("next steps") &&
              !t.includes("problem description")
            )
          })
          setSections(
            (filtered.length ? filtered : p.sections).map((s: any, i: number) => ({
              id: String(s.id || `sec-${i}`),
              title: String(s.title || ""),
              body: String(s.body || ""),
              status: String(s.status || ""),
            }))
          )
        }
        if (typeof p.invoiceLogo === "string") setInvoiceLogo(p.invoiceLogo)
        if (typeof p.stampImage === "string") setStampImage(toPrivateAssetUrl(p.stampImage))
        if (typeof p.signatureImage === "string") setSignatureImage(toPrivateAssetUrl(p.signatureImage))
      } catch (e) {
        toast({
          title: "Load failed",
          description: e instanceof Error ? e.message : "Could not load report.",
          variant: "destructive",
        })
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [savedId, toast, defaults])

  const uploadAsset = async (file: File, kind: "logo" | "signature" | "stamp") => {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "")
      reader.onerror = () => reject(new Error("Failed to read image"))
      reader.readAsDataURL(file)
    })
    const res = await fetch("/api/invoices/assets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ kind, filename: file.name, dataUrl }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data?.url) throw new Error(data?.error || "Upload failed")
    return String(data.url)
  }

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const url = await uploadAsset(file, "logo")
      setInvoiceLogo(url)
      localStorage.setItem(LOGO_STORAGE_KEY, url)
    } catch (err) {
      toast({ title: "Logo upload failed", description: err instanceof Error ? err.message : "Error", variant: "destructive" })
    }
    e.target.value = ""
  }

  const handleStampUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const url = await uploadAsset(file, "stamp")
      setStampImage(url)
      localStorage.setItem(STAMP_STORAGE_KEY, url)
    } catch (err) {
      toast({ title: "Stamp upload failed", description: err instanceof Error ? err.message : "Error", variant: "destructive" })
    }
    e.target.value = ""
  }

  const handleSignatureUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const url = await uploadAsset(file, "signature")
      setSignatureImage(url)
      localStorage.setItem(SIGNATURE_STORAGE_KEY, url)
    } catch (err) {
      toast({ title: "Signature upload failed", description: err instanceof Error ? err.message : "Error", variant: "destructive" })
    }
    e.target.value = ""
  }

  const updateSection = (id: string, patch: Partial<ReportSection>) => {
    setSections((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)))
  }
  const addSection = () => setSections((prev) => [...prev, newSection(prev.length + 1)])
  const removeSection = (id: string) => setSections((prev) => (prev.length > 1 ? prev.filter((s) => s.id !== id) : prev))

  const applyMarkupShortcut = (
    e: KeyboardEvent<HTMLTextAreaElement>,
    value: string,
    onChange: (next: string) => void
  ) => {
    if (!(e.ctrlKey || e.metaKey)) return
    const key = e.key.toLowerCase()
    if (key !== "b" && key !== "i") return
    e.preventDefault()
    const el = e.currentTarget
    const start = el.selectionStart ?? 0
    const end = el.selectionEnd ?? 0
    const marker = key === "b" ? "**" : "*"
    const emptyLabel = key === "b" ? "bold text" : "italic text"
    const { next, caretStart, caretEnd } = wrapSelectionMarkup(value, start, end, marker, emptyLabel)
    onChange(next)
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(caretStart, caretEnd)
    })
  }

  const buildPayload = () => ({
    documentKind: isAgreement ? "agreement" : "technical_report",
    dashboardScope: "main",
    invoiceId: savedId || undefined,
    invoiceNumber: reportNumber,
    reportNumber,
    reportTitle,
    documentRevision,
    confidentiality,
    clientName: toName.trim() || "Client",
    clientAddress: toAddress,
    toName,
    toAddress,
    fromName,
    fromEmail,
    fromPhone,
    companyWebsite,
    companyTagline,
    fromDepartment,
    footerPhone,
    footerEmail,
    footerAddress,
    issueDate: reportDate,
    reportDate,
    machineName,
    serialNumber,
    application,
    subject,
    problemDescription,
    closureNote,
    preparedByName,
    preparedByTitle,
    signerName: preparedByName,
    signerTitle: preparedByTitle,
    sections,
    invoiceLogo,
    stampImage,
    signatureImage,
    currency: "TZS",
    totals: { subtotal: 0, taxAmount: 0, grandTotal: 0 },
    ...(isAgreement ? { linkedInvoiceNumber: machineName.trim() } : {}),
  })

  const saveReport = async (silent = false) => {
    if (!toName.trim()) {
      toast({ title: "Client required", description: "Enter who the report is addressed to.", variant: "destructive" })
      return null
    }
    setIsSaving(true)
    try {
      const res = await fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(buildPayload()),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data?.error || data?.details || "Failed to save report")
      if (data?.invoice?.invoice_number) setReportNumber(String(data.invoice.invoice_number))
      const nextId = String(data?.invoice?.id || "")
      if (!savedId && nextId) {
        const nextParams = new URLSearchParams(searchParams.toString())
        nextParams.set("invoiceId", nextId)
        if (!nextParams.get("mode")) nextParams.set("mode", "edit")
        router.replace(`${pathname}?${nextParams.toString()}`)
      }
      if (!silent) {
        toast({
          title: "Report saved",
          description: `${String(data?.invoice?.invoice_number || reportNumber)} saved.`,
        })
      }
      return data?.invoice
    } catch (e) {
      if (!silent) {
        toast({
          title: "Save failed",
          description: e instanceof Error ? e.message : "Could not save report.",
          variant: "destructive",
        })
      }
      return null
    } finally {
      setIsSaving(false)
    }
  }

  const sectionsHtml = useMemo(
    () =>
      sections
        .map((sec) => {
          const statusHtml = sec.status?.trim()
            ? `<p style="margin:0 0 6px;font-size:11px;font-weight:700;color:${INV.blue};">${escapeHtml(sec.status.trim())}</p>`
            : ""
          return `
            <section style="margin:0 0 16px;padding-bottom:14px;border-bottom:1px solid #e2e8f0;">
              <h3 style="margin:0 0 6px;font-size:12px;font-weight:800;color:#0f172a;letter-spacing:0.04em;text-transform:uppercase;">
                ${escapeHtml(sec.title)}
              </h3>
              ${statusHtml}
              <p style="margin:0;font-size:12px;line-height:1.7;color:#334155;white-space:pre-line;">${convertInlineMarkupToHtml(sec.body || "—")}</p>
            </section>`
        })
        .join(""),
    [sections]
  )

  const downloadPdf = async () => {
    if (!isPreviewOnly) {
      const saved = await saveReport(true)
      if (!saved && !savedId) return
    }
    const logoHtml = invoiceLogo
      ? `<img src="${invoiceLogo}" alt="" style="height:56px;max-width:110px;object-fit:contain;" />`
      : ""
    const stampHtml = stampImage
      ? `<img src="${stampImage}" alt="" style="max-height:110px;max-width:200px;object-fit:contain;margin-top:8px;" />`
      : ""
    const sigHtml = signatureImage
      ? `<img src="${signatureImage}" alt="" style="height:44px;max-width:150px;object-fit:contain;margin:6px 0;" />`
      : ""

    const html = `<!doctype html><html><head><meta charset="utf-8" /><title>${escapeHtml(reportNumber)}.pdf</title>
      <style>
        @page { size: A4; margin: 16mm 14mm 18mm; }
        body { margin:0; font-family: "Segoe UI", Calibri, Arial, sans-serif; color:#0f172a; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
        .wrap { max-width:780px; margin:0 auto; }
        .band { height:4px; background:${INV.blue}; }
        .head { display:flex; justify-content:space-between; gap:16px; align-items:flex-start; padding:14px 0 10px; }
        .co { font-size:15px; font-weight:800; letter-spacing:0.01em; }
        .dept { display:flex; align-items:center; flex-wrap:wrap; gap:6px; margin-top:3px; }
        .dept-tag { font-size:9px; letter-spacing:0.12em; color:#64748b; font-weight:800; text-transform:uppercase; }
        .dept-name { font-size:11px; font-weight:800; color:#ea580c; }
        .dept-tag + .dept-name { padding-left:6px; border-left:1.5px solid #cbd5e1; }
        .doc-type { font-size:18px; font-weight:900; letter-spacing:0.08em; color:${INV.blue}; text-align:right; }
        .meta-table, .equip-table { width:100%; border-collapse:collapse; margin-top:12px; font-size:11px; }
        .meta-table td, .equip-table td { border:1px solid #cbd5e1; padding:7px 9px; vertical-align:top; }
        .meta-table .k, .equip-table .k { width:28%; background:#f8fafc; font-weight:700; color:#334155; text-transform:uppercase; letter-spacing:0.04em; font-size:9px; }
        .subject { margin:14px 0 6px; padding:10px 12px; border:1px solid #cbd5e1; background:#fff; }
        .subject .k { font-size:9px; font-weight:800; letter-spacing:0.08em; text-transform:uppercase; color:#64748b; }
        .subject .v { margin-top:4px; font-size:13px; font-weight:700; color:#0f172a; }
        .problem { margin:8px 0 6px; padding:10px 12px; border:1px solid #cbd5e1; background:#fff; }
        .problem .k { font-size:9px; font-weight:800; letter-spacing:0.08em; text-transform:uppercase; color:#64748b; }
        .problem .v { margin-top:4px; font-size:12px; line-height:1.65; color:#334155; white-space:pre-line; }
        .body-title { margin:18px 0 12px; font-size:13px; font-weight:900; letter-spacing:0.06em; text-transform:uppercase; color:#0f172a; border-bottom:2px solid ${INV.blue}; padding-bottom:6px; }
        .closure { margin-top:8px; border:1px solid #cbd5e1; }
        .closure-h { background:#184a96; color:#fff; font-size:10px; font-weight:800; letter-spacing:0.1em; text-transform:uppercase; padding:8px 12px; }
        .closure-b { padding:12px; font-size:12px; line-height:1.65; color:#334155; white-space:pre-line; }
        .sign { margin-top:28px; display:grid; grid-template-columns:1fr 1fr; gap:24px; }
        .sign .box { border-top:1px solid #94a3b8; padding-top:10px; }
        .sign .lbl { font-size:9px; font-weight:800; letter-spacing:0.08em; text-transform:uppercase; color:#64748b; }
        .footer { margin-top:28px; border-top:2px solid ${INV.blue}; padding-top:10px; }
        .footer-row { display:flex; justify-content:space-between; gap:10px; font-size:9px; color:#64748b; }
        .conf { margin-top:6px; font-size:9px; font-style:italic; color:#64748b; }
        .url { text-align:right; font-size:9px; font-weight:600; margin-top:4px; }
        .url a { color:#475569; text-decoration:none; }
      </style></head><body>
      <div class="wrap">
        <div class="band"></div>
        <div class="head">
          <div style="display:flex;gap:12px;align-items:center;">
            ${logoHtml}
            <div>
              <div class="co">${escapeHtml(fromName)}</div>
              ${companyTagline.trim() || fromDepartment.trim() ? `<div class="dept">${companyTagline.trim() ? `<span class="dept-tag">${escapeHtml(companyTagline.trim())}</span>` : ""}${fromDepartment.trim() ? `<span class="dept-name">${escapeHtml(fromDepartment.trim())}</span>` : ""}</div>` : ""}
              <div style="font-size:10px;color:#64748b;margin-top:4px;">${escapeHtml(fromEmail)} · ${escapeHtml(fromPhone)}</div>
            </div>
          </div>
          <div>
            <div class="doc-type">${isAgreement ? "AGREEMENT" : "TECHNICAL REPORT"}</div>
            <div class="url"><a href="${escapeHtml(websiteHref)}">${escapeHtml(websiteDisplay)}</a></div>
          </div>
        </div>
        <table class="meta-table">
          <tr><td class="k">Document no.</td><td>${escapeHtml(reportNumber)}</td><td class="k">Date</td><td>${escapeHtml(formatLongDate(reportDate))}</td></tr>
          <tr><td class="k">Revision</td><td>${escapeHtml(documentRevision || "Rev. 00")}</td><td class="k">Pages</td><td>As printed</td></tr>
        </table>
        <table class="equip-table">
          <tr><td class="k">Prepared for</td><td><strong>${escapeHtml(toName || "Client")}</strong>${toAddress.trim() ? `<div style="margin-top:4px;white-space:pre-line;color:#64748b;font-size:10px;">${escapeHtml(toAddress.trim())}</div>` : ""}</td></tr>
          ${
            isAgreement
              ? `<tr><td class="k">Supplier</td><td><strong>${escapeHtml(fromName)}</strong><div style="margin-top:4px;white-space:pre-line;color:#64748b;font-size:10px;">${escapeHtml(footerAddress)}</div></td></tr>
          <tr><td class="k">Related invoice</td><td>${escapeHtml(machineName || "—")}</td></tr>
          <tr><td class="k">Governing law</td><td>${escapeHtml(application || "United Republic of Tanzania")}</td></tr>`
              : `<tr><td class="k">Inspection system</td><td>${escapeHtml(machineName || "—")}</td></tr>
          <tr><td class="k">Serial number</td><td>${escapeHtml(serialNumber || "—")}</td></tr>
          <tr><td class="k">Application</td><td>${escapeHtml(application || "—")}</td></tr>`
          }
        </table>
        <div class="subject">
          <div class="k">${isAgreement ? "Agreement title" : "Subject"}</div>
          <div class="v">${escapeHtml(isAgreement ? reportTitle || subject || "—" : subject || "—")}</div>
        </div>
        <div class="problem">
          <div class="k">${isAgreement ? "Recitals" : "Problem Description"}</div>
          <div class="v">${convertInlineMarkupToHtml(problemDescription || "—")}</div>
        </div>
        <div class="body-title">${escapeHtml(isAgreement ? "Terms of agreement" : reportTitle)}</div>
        ${sectionsHtml}
        <div class="closure">
          <div class="closure-h">${isAgreement ? "Related documents &amp; acceptance" : "Document closure — attachment &amp; approval"}</div>
          <div class="closure-b">${convertInlineMarkupToHtml(closureNote)}</div>
        </div>
        <div class="sign">
          <div class="box">
            <div class="lbl">Prepared by</div>
            <div style="font-family:Georgia,serif;font-style:italic;font-size:15px;margin-top:8px;">${escapeHtml(preparedByName)}</div>
            ${sigHtml}
            <div style="font-size:11px;color:#64748b;margin-top:4px;">${escapeHtml(preparedByTitle)}</div>
            <div style="font-size:11px;font-weight:700;">${escapeHtml(fromName)}</div>
          </div>
          <div class="box" style="text-align:right;">
            <div class="lbl">Company authorisation</div>
            ${stampHtml}
          </div>
        </div>
        <div class="footer">
          <div class="footer-row">
            <span>${escapeHtml(footerPhone)}</span>
            <span>${escapeHtml(footerEmail)}</span>
            <span>${escapeHtml(footerAddress)}</span>
          </div>
          <div class="conf">${escapeHtml(confidentiality)}</div>
        </div>
      </div>
      </body></html>`

    const iframe = document.createElement("iframe")
    iframe.style.position = "fixed"
    iframe.style.right = "0"
    iframe.style.bottom = "0"
    iframe.style.width = "0"
    iframe.style.height = "0"
    iframe.style.border = "0"
    document.body.appendChild(iframe)
    const doc = iframe.contentDocument || iframe.contentWindow?.document
    if (!doc) return
    doc.open()
    doc.write(html)
    doc.close()
    window.setTimeout(() => {
      iframe.contentWindow?.focus()
      iframe.contentWindow?.print()
      window.setTimeout(() => iframe.remove(), 1000)
    }, 400)
  }

  const loadTspTemplate = () => {
    const d: TechnicalReportDefaults = TSP_XRAY_PSU_REPORT
    setReportTitle(d.reportTitle)
    setDocumentRevision(d.documentRevision)
    setConfidentiality(d.confidentiality)
    setToName(d.toName)
    setToAddress(d.toAddress)
    setSubject(d.subject)
    setProblemDescription(d.problemDescription)
    setMachineName(d.machineName)
    setSerialNumber(d.serialNumber)
    setApplication(d.application)
    setClosureNote(d.closureNote)
    setSections(d.sections.map((s) => ({ ...s, id: `${s.id}-${Date.now()}` })))
    setSignatureImage(SIGNATURE_PUBLIC_URL)
    setStampImage(STAMP_PUBLIC_URL)
    toast({ title: "Template loaded", description: "TSP X-ray PSU diagnostic report applied." })
  }

  return (
    <div className={cn("space-y-6", themeClasses.mainText)}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            {isAgreement ? "Agreement Studio" : "Technical Report Studio"}
          </h1>
          <p className={cn("mt-1 text-sm", themeClasses.textNeutralSecondary)}>
            {isAgreement
              ? "Formal contracts and payment agreements. Linked invoices and schedules are referenced, not duplicated."
              : "Formal diagnostic reports for clients. Proforma invoice attaches separately — not repeated in the body."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={isAgreement ? "/documents?kind=agreement" : "/technical-reports/list"} className="gap-1">
              <ArrowLeft className="h-3.5 w-3.5" />
              {isAgreement ? "Saved agreements" : "Saved Reports"}
            </Link>
          </Button>
          {!isPreviewOnly ? (
            <>
              {!isAgreement ? (
                <Button type="button" size="sm" variant="outline" onClick={loadTspTemplate}>
                  Load TSP X-ray template
                </Button>
              ) : null}
              <Button type="button" size="sm" onClick={() => saveReport(false)} disabled={isSaving || isLoading}>
                {isSaving ? "Saving…" : "Save Report"}
              </Button>
            </>
          ) : null}
          <Button type="button" size="sm" variant="outline" className="gap-1" onClick={downloadPdf}>
            <FileDown className="h-3.5 w-3.5" />
            Download PDF
          </Button>
          <Button type="button" size="sm" variant="outline" className="gap-1" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            Print
          </Button>
        </div>
      </div>

      {!isPreviewOnly ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 print:hidden">
          <span className="inline-flex items-center gap-1.5 font-semibold"><Pencil className="h-3.5 w-3.5" /> Click any text on the {isAgreement ? "agreement" : "report"} to change it.</span>
          <span>Ctrl+B bold · Ctrl+I italic · click the logo, signature or stamp to change it.</span>
        </div>
      ) : null}

      <input ref={logoInputRef} type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
      <input ref={signatureInputRef} type="file" accept="image/*" className="hidden" onChange={handleSignatureUpload} />
      <input ref={stampInputRef} type="file" accept="image/*" className="hidden" onChange={handleStampUpload} />

      <div key={savedId || "new-report"} className="print:shadow-none">
            <div className={cn("mx-auto max-w-4xl bg-white text-slate-900 shadow-md ring-1 ring-slate-200 print:max-w-none print:shadow-none print:ring-0", isLoading && "opacity-60")}>
              <div className="h-1 w-full" style={{ background: INV.blue }} />
              <div className="px-5 pt-5 pb-6 sm:px-10 sm:pt-8 sm:pb-10">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <DocImage src={invoiceLogo} edit={edit} label="Logo" onPick={() => logoInputRef.current?.click()} onClear={() => setInvoiceLogo("")}
                      className="h-14 w-auto max-w-[110px] object-contain" emptyClassName="h-12 w-14" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-extrabold tracking-tight"><DocText edit={edit} label="Company name" value={fromName} onChange={setFromName} /></p>
                      <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-500"><DocText edit={edit} label="Company tagline" value={companyTagline} onChange={setCompanyTagline} fallback="" /></p>
                      <p className="text-[11px] font-extrabold text-orange-600"><DocText edit={edit} label="Department" value={fromDepartment} onChange={setFromDepartment} fallback="" /></p>
                      <p className="mt-1 text-[10px] text-slate-500">
                        <DocText edit={edit} inline label="Company email" value={fromEmail} onChange={setFromEmail} /> · <DocText edit={edit} inline label="Company phone" value={fromPhone} onChange={setFromPhone} />
                      </p>
                    </div>
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="text-lg font-black tracking-[0.08em]" style={{ color: INV.blue }}>
                      {isAgreement ? "AGREEMENT" : "TECHNICAL REPORT"}
                    </p>
                    <p className="mt-1 text-[10px] font-semibold text-slate-600">
                      {edit ? (
                        <DocText edit inline label="Website" value={companyWebsite} onChange={setCompanyWebsite} className="sm:text-right" />
                      ) : (
                        <a href={websiteHref} target="_blank" rel="noopener noreferrer" className="hover:underline">{websiteDisplay}</a>
                      )}
                    </p>
                  </div>
                </div>

                <table className="mt-4 w-full border-collapse text-[11px]">
                  <tbody>
                    <tr>
                      <td className="w-[22%] border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[9px] font-bold uppercase tracking-wide text-slate-600">Document no.</td>
                      <td className="border border-slate-300 px-2.5 py-1.5 font-semibold"><DocText edit={edit} label="Document number" value={reportNumber} onChange={setReportNumber} /></td>
                      <td className="w-[14%] border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[9px] font-bold uppercase tracking-wide text-slate-600">Date</td>
                      <td className="border border-slate-300 px-2.5 py-1.5">
                        {edit ? <DocText edit type="date" label="Date" value={reportDate} onChange={setReportDate} /> : formatLongDate(reportDate)}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[9px] font-bold uppercase tracking-wide text-slate-600">Revision</td>
                      <td className="border border-slate-300 px-2.5 py-1.5"><DocText edit={edit} label="Revision" placeholder="Rev. 00" value={documentRevision} onChange={setDocumentRevision} fallback="Rev. 00" /></td>
                      <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[9px] font-bold uppercase tracking-wide text-slate-600">Type</td>
                      <td className="border border-slate-300 px-2.5 py-1.5">{isAgreement ? "Legal agreement" : "Diagnostic & repair"}</td>
                    </tr>
                  </tbody>
                </table>

                <table className="mt-3 w-full border-collapse text-[11px]">
                  <tbody>
                    <tr>
                      <td className="w-[28%] border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[9px] font-bold uppercase tracking-wide text-slate-600">Prepared for</td>
                      <td className="border border-slate-300 px-2.5 py-1.5">
                        <p className="font-bold"><DocText edit={edit} label="Client name" placeholder="Client name" value={toName} onChange={setToName} fallback="Client" /></p>
                        {edit || toAddress.trim() ? (
                          <DocArea edit={edit} markup={false} label="Client address" placeholder="Client address" value={toAddress} onChange={setToAddress} className="mt-1 whitespace-pre-line text-[10px] text-slate-500" />
                        ) : null}
                      </td>
                    </tr>
                    {isAgreement ? (
                      <>
                        <tr>
                          <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[9px] font-bold uppercase tracking-wide text-slate-600">Supplier</td>
                          <td className="border border-slate-300 px-2.5 py-1.5 font-semibold">{fromName}</td>
                        </tr>
                        <tr>
                          <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[9px] font-bold uppercase tracking-wide text-slate-600">Related invoice</td>
                          <td className="border border-slate-300 px-2.5 py-1.5 font-semibold"><DocText edit={edit} label="Related invoice" placeholder="e.g. INV-2026-S-HCIR-0006" value={machineName} onChange={setMachineName} /></td>
                        </tr>
                        <tr>
                          <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[9px] font-bold uppercase tracking-wide text-slate-600">Governing law</td>
                          <td className="border border-slate-300 px-2.5 py-1.5"><DocText edit={edit} label="Governing law" placeholder="United Republic of Tanzania" value={application} onChange={setApplication} fallback="United Republic of Tanzania" /></td>
                        </tr>
                      </>
                    ) : (
                      <>
                        <tr>
                          <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[9px] font-bold uppercase tracking-wide text-slate-600">Inspection system</td>
                          <td className="border border-slate-300 px-2.5 py-1.5 font-semibold"><DocText edit={edit} label="Inspection system" placeholder="e.g. ANDREX SMART 583" value={machineName} onChange={setMachineName} /></td>
                        </tr>
                        <tr>
                          <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[9px] font-bold uppercase tracking-wide text-slate-600">Serial number</td>
                          <td className="border border-slate-300 px-2.5 py-1.5"><DocText edit={edit} label="Serial number" value={serialNumber} onChange={setSerialNumber} /></td>
                        </tr>
                        <tr>
                          <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[9px] font-bold uppercase tracking-wide text-slate-600">Application</td>
                          <td className="border border-slate-300 px-2.5 py-1.5"><DocText edit={edit} label="Application" value={application} onChange={setApplication} /></td>
                        </tr>
                      </>
                    )}
                  </tbody>
                </table>

                <div className="mt-3 border border-slate-300 px-3 py-2.5">
                  <p className="text-[9px] font-extrabold uppercase tracking-[0.08em] text-slate-500">{isAgreement ? "Agreement title" : "Subject"}</p>
                  <p className="mt-1 text-sm font-bold text-slate-900">
                    {isAgreement
                      ? <DocText edit={edit} label="Agreement title" value={reportTitle} onChange={setReportTitle} fallback={subject || "—"} />
                      : <DocText edit={edit} label="Subject" value={subject} onChange={setSubject} />}
                  </p>
                </div>

                <div className="mt-2 border border-slate-300 px-3 py-2.5">
                  <p className="text-[9px] font-extrabold uppercase tracking-[0.08em] text-slate-500">{isAgreement ? "Recitals" : "Problem Description"}</p>
                  <DocArea edit={edit} label={isAgreement ? "Recitals" : "Problem description"} value={problemDescription} onChange={setProblemDescription}
                    onKeyDown={(e) => applyMarkupShortcut(e, problemDescription, setProblemDescription)}
                    className="mt-1 whitespace-pre-line text-xs leading-relaxed text-slate-700" />
                </div>

                <h2 className="mt-5 border-b-2 pb-1.5 text-[12px] font-black uppercase tracking-[0.06em] text-slate-900" style={{ borderColor: INV.blue }}>
                  {isAgreement ? "Terms of agreement" : <DocText edit={edit} label="Report title" value={reportTitle} onChange={setReportTitle} className="uppercase" />}
                </h2>

                <div className="mt-4 space-y-0">
                  {sections.map((sec, i) => (
                    <section key={sec.id} className="group/sec relative border-b border-slate-200 py-3.5 last:border-b-0">
                      {edit ? (
                        <button type="button" onClick={() => removeSection(sec.id)} disabled={sections.length < 2} aria-label={`Remove section ${i + 1}`} title="Remove this section"
                          className="absolute -right-2 top-3 hidden h-7 w-7 place-items-center rounded-lg bg-white text-slate-400 shadow ring-1 ring-slate-200 hover:text-red-600 group-hover/sec:grid disabled:opacity-40 print:!hidden sm:-right-8">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                      <h3 className="text-[11px] font-extrabold uppercase tracking-[0.04em] text-slate-900">
                        <DocText edit={edit} label="Section title" value={sec.title} onChange={(v) => updateSection(sec.id, { title: v })} className="uppercase" />
                      </h3>
                      {edit || sec.status?.trim() ? (
                        <p className="mt-1 text-[11px] font-bold" style={{ color: INV.blue }}>
                          <DocText edit={edit} label="Status line (optional)" placeholder="Status line (optional), e.g. Status: Working within specification" value={sec.status || ""} onChange={(v) => updateSection(sec.id, { status: v })} fallback="" />
                        </p>
                      ) : null}
                      <DocArea edit={edit} label="Section text" placeholder="Write this section…" value={sec.body} onChange={(v) => updateSection(sec.id, { body: v })}
                        onKeyDown={(e) => applyMarkupShortcut(e, sec.body, (next) => updateSection(sec.id, { body: next }))}
                        className="mt-2 whitespace-pre-line text-xs leading-relaxed text-slate-600" />
                    </section>
                  ))}
                  {edit ? (
                    <button type="button" onClick={addSection}
                      className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 py-2 text-xs font-semibold text-slate-500 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800 print:hidden">
                      <Plus className="h-3.5 w-3.5" /> Add section
                    </button>
                  ) : null}
                </div>

                <div className="mt-5 overflow-hidden border border-slate-300">
                  <div className="px-3 py-2 text-[10px] font-extrabold uppercase tracking-[0.1em] text-white" style={{ background: INV.blue }}>
                    {isAgreement ? "Related documents & acceptance" : "Document closure — attachment & approval"}
                  </div>
                  <div className="px-3 py-3">
                    <DocArea edit={edit} label="Document closure" value={closureNote} onChange={setClosureNote}
                      onKeyDown={(e) => applyMarkupShortcut(e, closureNote, setClosureNote)}
                      className="whitespace-pre-line text-xs leading-relaxed text-slate-600" />
                  </div>
                </div>

                <div className="mt-8 grid grid-cols-1 gap-8 sm:grid-cols-2">
                  <div className="border-t border-slate-400 pt-3">
                    <p className="text-[9px] font-extrabold uppercase tracking-[0.08em] text-slate-500">Prepared by</p>
                    <p className="mt-2 font-['Georgia',serif] text-base italic text-slate-700"><DocText edit={edit} label="Prepared by" value={preparedByName} onChange={setPreparedByName} /></p>
                    <div className="mt-2">
                      <DocImage src={signatureImage} edit={edit} label="Signature" onPick={() => signatureInputRef.current?.click()} onClear={() => setSignatureImage("")}
                        className="block h-11 max-w-[150px] object-contain" />
                    </div>
                    <p className="mt-1 text-xs text-slate-500"><DocText edit={edit} label="Title / role" value={preparedByTitle} onChange={setPreparedByTitle} fallback="" /></p>
                    <p className="text-xs font-bold text-slate-800">{fromName}</p>
                  </div>
                  <div className="border-t border-slate-400 pt-3 text-left sm:text-right">
                    <p className="text-[9px] font-extrabold uppercase tracking-[0.08em] text-slate-500">Company authorisation</p>
                    <div className="mt-3 sm:flex sm:justify-end">
                      <DocImage src={stampImage} edit={edit} label="Stamp" onPick={() => stampInputRef.current?.click()} onClear={() => setStampImage("")}
                        className="block h-24 w-auto max-w-[200px] object-contain opacity-95" emptyClassName="h-16 w-32" />
                    </div>
                  </div>
                </div>

                <div className="mt-8 border-t-2 pt-3" style={{ borderColor: INV.blue }}>
                  <div className="grid grid-cols-1 gap-1 text-[9px] text-slate-500 sm:grid-cols-3">
                    <span><DocText edit={edit} label="Footer phone" value={footerPhone} onChange={setFooterPhone} fallback="" /></span>
                    <span className="sm:text-center"><DocText edit={edit} label="Footer email" value={footerEmail} onChange={setFooterEmail} fallback="" className="sm:text-center" /></span>
                    <span className="sm:text-right"><DocText edit={edit} label="Footer address" value={footerAddress} onChange={setFooterAddress} fallback="" className="sm:text-right" /></span>
                  </div>
                  <p className="mt-2 text-[9px] italic text-slate-500"><DocText edit={edit} label="Confidentiality line" value={confidentiality} onChange={setConfidentiality} fallback="" /></p>
                </div>
              </div>
            </div>
      </div>
    </div>
  )
}
