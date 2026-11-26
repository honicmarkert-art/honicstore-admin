"use client"

/** Search box in the top bar: orders, customers, sellers, products and documents. Ctrl+K / ⌘K opens it. */
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Boxes, FileText, Loader2, Package, Search, Store, User } from 'lucide-react'

type Hit = { type: 'order' | 'customer' | 'seller' | 'product' | 'document'; title: string; sub: string; href: string }
const ICON = { order: Package, customer: User, seller: Store, product: Boxes, document: FileText }

export function GlobalSearch() {
  const router = useRouter()
  const box = useRef<HTMLInputElement>(null)
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<Hit[]>([])
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sel, setSel] = useState(0)

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); box.current?.focus(); setOpen(true) } }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])

  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) { setHits([]); return } // eslint-disable-line react-hooks/set-state-in-effect -- clear results for short input
    const ctrl = new AbortController()
    const t = setTimeout(async () => {
      setBusy(true)
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { credentials: 'same-origin', signal: ctrl.signal })
        const d = await r.json().catch(() => ({}))
        setHits(Array.isArray(d.hits) ? d.hits : []); setSel(0)
      } catch { /* aborted */ } finally { setBusy(false) }
    }, 250)
    return () => { clearTimeout(t); ctrl.abort() }
  }, [q])

  const go = (h: Hit) => { setOpen(false); setQ(''); setHits([]); router.push(h.href) }

  return (
    <div className="relative w-full max-w-md">
      <label className="relative block">
        <span className="sr-only">Search orders, customers, products, documents</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input ref={box} value={q} onChange={(e) => { setQ(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(hits.length - 1, s + 1)) }
            if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)) }
            if (e.key === 'Enter' && hits[sel]) go(hits[sel])
            if (e.key === 'Escape') { setOpen(false); box.current?.blur() }
          }}
          placeholder="Search order, phone, customer, product, invoice…" maxLength={60}
          className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-14 text-sm outline-none transition placeholder:text-slate-400 focus:border-orange-400 focus:bg-white focus:ring-4 focus:ring-orange-100" />
        <span className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-slate-200 px-1.5 text-[10px] font-semibold text-slate-400 sm:block">Ctrl K</span>
      </label>
      {open && q.trim().length >= 2 && (
        <div className="absolute left-0 right-0 z-50 mt-2 max-h-[70vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-2xl" role="listbox">
          {busy && hits.length === 0 && <p className="flex items-center gap-2 px-3 py-3 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Searching…</p>}
          {!busy && hits.length === 0 && <p className="px-3 py-3 text-sm text-slate-500">Nothing found.</p>}
          {hits.map((h, i) => {
            const Icon = ICON[h.type]
            return (
              <button key={`${h.type}-${h.href}`} type="button" role="option" aria-selected={i === sel} onMouseDown={(e) => e.preventDefault()} onClick={() => go(h)} onMouseEnter={() => setSel(i)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left ${i === sel ? 'bg-orange-50' : ''}`}>
                <Icon className="h-4 w-4 shrink-0 text-slate-400" />
                <span className="min-w-0"><span className="block truncate text-sm font-semibold text-slate-900">{h.title}</span>{h.sub && <span className="block truncate text-xs text-slate-500">{h.sub}</span>}</span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
