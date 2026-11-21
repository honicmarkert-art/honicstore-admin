"use client"

import { useEffect, useState } from "react"

export const SHARE_INVOICE_WEBSITE = "share.honiccompany.com"
export const WWW_COMPANY_WEBSITE = "www.honiccompany.com"
export const WWW_STORE_WEBSITE = "www.honiccompanystore.com"
const OLD_PROJECT_WEBSITE = "inova.honiccompany.com"
const STORAGE_KEY = "honic-invoice-websites"
const BUILTIN_WEBSITES = [SHARE_INVOICE_WEBSITE, WWW_COMPANY_WEBSITE, WWW_STORE_WEBSITE]

export function invoiceWebsiteHost(value: string, fallback: string): string {
  const host = String(value || "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .split("/")[0]
    .replace(/\/+$/, "")
    .toLowerCase()
  if (host === OLD_PROJECT_WEBSITE) return SHARE_INVOICE_WEBSITE
  return host || fallback
}

function readAddedWebsites(): string[] {
  if (typeof window === "undefined") return []
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "[]")
    if (!Array.isArray(parsed)) return []
    return parsed
      .map((item) => invoiceWebsiteHost(String(item), ""))
      .filter((host) => host && !BUILTIN_WEBSITES.includes(host))
  } catch {
    return []
  }
}

function rememberInvoiceWebsite(host: string) {
  if (!host || BUILTIN_WEBSITES.includes(host)) return
  const next = [...readAddedWebsites().filter((item) => item !== host), host].slice(-12)
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
}

export function InvoiceWebsiteField({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const [added, setAdded] = useState<string[]>([])
  const [draft, setDraft] = useState("")
  const [adding, setAdding] = useState(false)

  useEffect(() => {
    setAdded(readAddedWebsites())
  }, [])

  const options = [...BUILTIN_WEBSITES, ...added]
  if (value && !options.includes(value)) options.push(value)

  const commitDraft = () => {
    const host = invoiceWebsiteHost(draft, "")
    if (!host) {
      setAdding(false)
      setDraft("")
      return
    }
    rememberInvoiceWebsite(host)
    setAdded(readAddedWebsites())
    onChange(host)
    setDraft("")
    setAdding(false)
  }

  return (
    <span className="inline-flex max-w-full items-center justify-end gap-1 print:hidden">
      <select
        aria-label="Invoice website"
        value={options.includes(value) ? value : options[0]}
        onChange={(event) => {
          if (event.target.value === "__add__") {
            setAdding(true)
            return
          }
          onChange(event.target.value)
        }}
        className="max-w-[220px] cursor-pointer border-0 bg-transparent p-0 text-right text-[9px] font-semibold text-slate-600 outline-none sm:text-[10px]"
      >
        {options.map((host) => (
          <option key={host} value={host}>
            {host}
          </option>
        ))}
        <option value="__add__">Add a site</option>
      </select>
      {adding ? (
        <input
          autoFocus
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault()
              commitDraft()
            }
            if (event.key === "Escape") {
              setAdding(false)
              setDraft("")
            }
          }}
          onBlur={commitDraft}
          placeholder="site.com"
          className="w-36 border-b border-slate-300 bg-transparent text-[10px] text-slate-700 outline-none"
        />
      ) : null}
    </span>
  )
}
