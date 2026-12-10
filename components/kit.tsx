"use client"

/**
 * Admin UI kit: data hook (redirects to sign-in when the session ends), send helper, and small,
 * consistent building blocks (page header, cards, badges, buttons, inputs, table, pager, drawer).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight, Loader2, X } from 'lucide-react'

/** Money for the screens; null / undefined (an amount staff may not see, see lib/hide-money.ts) shows "—". */
export const tsh = (n: number | null | undefined) => (n == null ? '—' : `TSh ${Math.round(Number(n) || 0).toLocaleString('en-US')}`)
export const when = (iso?: string | null, time = true) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', ...(time ? { hour: '2-digit', minute: '2-digit' } : {}) }) : '—')
export const ago = (iso?: string | null) => {
  if (!iso) return '—'
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : m < 43200 ? `${Math.floor(m / 1440)} d ago` : when(iso, false)
}

function toLogin() {
  clearAdminCache()
  if (typeof window !== 'undefined') window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`
}

/**
 * Page cache: the last answer of every /api/* address opened in this tab, kept in memory and in
 * sessionStorage (gone when the tab closes, cleared on sign-out). A page opened again shows it at once,
 * then asks the server quietly and redraws only if something changed.
 */
type Cached = { body: string; data: unknown }
const memCache = new Map<string, Cached>()
const STORE = 'honic-admin-cache:'
const MAX_ENTRIES = 150
const MAX_STORED = 400_000 // characters; bigger answers stay in memory only
function readCache(url: string, withStorage: boolean): Cached | null {
  const m = memCache.get(url)
  if (m || !withStorage || typeof window === 'undefined') return m || null
  try {
    const body = window.sessionStorage.getItem(STORE + url)
    if (!body) return null
    const e = { body, data: JSON.parse(body) }
    memCache.set(url, e)
    return e
  } catch { return null }
}
function writeCache(url: string, e: Cached) {
  memCache.delete(url); memCache.set(url, e)
  if (memCache.size > MAX_ENTRIES) memCache.delete(memCache.keys().next().value as string)
  if (typeof window === 'undefined') return
  try {
    if (e.body.length <= MAX_STORED) window.sessionStorage.setItem(STORE + url, e.body)
    else window.sessionStorage.removeItem(STORE + url)
  } catch {
    // storage full: start the stored copy again from empty; memory still has everything
    try { for (const k of Object.keys(window.sessionStorage)) if (k.startsWith(STORE)) window.sessionStorage.removeItem(k) } catch { /* not available */ }
  }
}
/** Forget every cached page (sign-out, or the session ended). */
export function clearAdminCache() {
  memCache.clear()
  if (typeof window === 'undefined') return
  try { for (const k of Object.keys(window.sessionStorage)) if (k.startsWith(STORE)) window.sessionStorage.removeItem(k) } catch { /* not available */ }
}

/**
 * GET JSON from /api/*; null url = don't load. Shows the cached answer at once when there is one
 * (loading stays false), then checks the server; refreshing is true while that check runs.
 */
export function useAdmin<T>(url: string | null) {
  // memory only on the first render (sessionStorage is read after it, so server and browser agree)
  const [data, setDataState] = useState<T | null>(() => (url ? ((readCache(url, false)?.data as T) ?? null) : null))
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(() => !!url && !readCache(url, false))
  const [refreshing, setRefreshing] = useState(false)
  const seq = useRef(0)
  const shown = useRef<string | null>(null) // body of the answer on screen
  const load = useCallback(async () => {
    if (!url) return
    const n = ++seq.current
    const cached = readCache(url, true)
    if (cached && shown.current !== cached.body) { shown.current = cached.body; setDataState(cached.data as T); setError(null) }
    setLoading(!cached)
    setRefreshing(true)
    try {
      const res = await fetch(url, { credentials: 'same-origin', cache: 'no-store' })
      if (res.status === 401) return toLogin()
      const body = await res.text()
      if (n !== seq.current) return
      let d: Record<string, unknown> = {}
      try { d = JSON.parse(body) } catch { /* not JSON */ }
      if (!res.ok) throw new Error((d.error as string) || 'Could not load')
      writeCache(url, { body, data: d })
      if (shown.current !== body) { shown.current = body; setDataState(d as T) } // unchanged: no redraw
      setError(null)
    } catch (e) {
      if (n === seq.current) setError(e instanceof Error ? e.message : 'Could not load')
    } finally {
      if (n === seq.current) { setLoading(false); setRefreshing(false) }
    }
  }, [url])
  useEffect(() => { load() }, [load]) // eslint-disable-line react-hooks/set-state-in-effect -- loads when the url changes
  // a page that changes its own copy (after saving) also updates the cache, so going back shows it
  const setData = useCallback((next: T | null | ((prev: T | null) => T | null)) => {
    setDataState((prev) => {
      const v = typeof next === 'function' ? (next as (p: T | null) => T | null)(prev) : next
      if (url && v != null) { const body = JSON.stringify(v); shown.current = body; writeCache(url, { body, data: v }) }
      return v
    })
  }, [url])
  return { data, error, loading, refreshing, reload: load, setData }
}

/** POST / PATCH / DELETE JSON (or FormData) to /api/*; throws with the server's message. */
export async function send<T = Record<string, unknown>>(url: string, method: 'POST' | 'PATCH' | 'DELETE', body?: unknown): Promise<T> {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData
  const res = await fetch(url, { method, credentials: 'same-origin', headers: isForm ? undefined : { 'Content-Type': 'application/json' }, body: isForm ? (body as FormData) : body !== undefined ? JSON.stringify(body) : undefined })
  if (res.status === 401) { toLogin(); throw new Error('Please sign in again') }
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(d.error || 'Something went wrong')
  return d as T
}

/** Upload an image -> https URL */
export async function uploadImage(file: File, folder: 'products' | 'ads' | 'categories' | 'receipts') {
  const f = new FormData(); f.append('file', file); f.append('folder', folder)
  const d = await send<{ url: string }>('/api/upload', 'POST', f)
  return d.url
}

export function PageHeader({ title, text, children, back }: { title: string; text?: React.ReactNode; children?: React.ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {back && <Link href={back.href} className="mb-1 inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-orange-600"><ChevronLeft className="h-4 w-4" />{back.label}</Link>}
        <h1 className="text-2xl font-black tracking-tight text-slate-900 sm:text-[28px]">{title}</h1>
        {text && <p className="mt-1 text-sm text-slate-500">{text}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}

export const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]'
export function Card({ title, action, children, className = '', pad = true }: { title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`${card} ${className}`}>
      {(title || action) && <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5"><h2 className="text-sm font-bold text-slate-900">{title}</h2>{action}</div>}
      <div className={pad ? 'p-5' : ''}>{children}</div>
    </section>
  )
}

export function Stat({ label, value, hint, tone = 'slate', href, icon }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: 'slate' | 'orange' | 'emerald' | 'red' | 'sky'; href?: string; icon?: React.ReactNode }) {
  const tones = { slate: 'bg-slate-100 text-slate-600', orange: 'bg-orange-100 text-orange-700', emerald: 'bg-emerald-100 text-emerald-700', red: 'bg-red-100 text-red-700', sky: 'bg-sky-100 text-sky-700' }
  const body = (
    <div className={`${card} h-full p-4 transition ${href ? 'hover:border-orange-300 hover:shadow-md' : ''}`}>
      <div className="flex items-center justify-between gap-2"><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</p>{icon && <span className={`grid h-8 w-8 place-items-center rounded-lg ${tones[tone]}`}>{icon}</span>}</div>
      <p className="mt-2 text-lg font-black tabular-nums sm:text-2xl text-slate-900">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </div>
  )
  return href ? <Link href={href} className="block">{body}</Link> : body
}

const BADGE: Record<string, string> = {
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200', orange: 'bg-orange-50 text-orange-700 ring-orange-200', red: 'bg-red-50 text-red-700 ring-red-200',
  blue: 'bg-sky-50 text-sky-700 ring-sky-200', slate: 'bg-slate-100 text-slate-600 ring-slate-200', violet: 'bg-violet-50 text-violet-700 ring-violet-200',
}
export function Badge({ tone = 'slate', children }: { tone?: keyof typeof BADGE; children: React.ReactNode }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${BADGE[tone]}`}>{children}</span>
}

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost'; busy?: boolean; small?: boolean }
export function Btn({ variant = 'secondary', busy, small, className = '', children, disabled, ...rest }: BtnProps) {
  const v = {
    primary: 'bg-orange-500 text-white hover:bg-orange-600 shadow-sm',
    secondary: 'bg-white text-slate-800 ring-1 ring-inset ring-slate-200 hover:bg-slate-50',
    danger: 'bg-white text-red-700 ring-1 ring-inset ring-red-200 hover:bg-red-50',
    ghost: 'text-slate-600 hover:bg-slate-100',
  }[variant]
  return (
    <button {...rest} disabled={disabled || busy} className={`inline-flex items-center justify-center gap-1.5 rounded-xl font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${small ? 'px-3 py-1.5 text-xs' : 'px-4 py-2.5 text-sm'} ${v} ${className}`}>
      {busy && <Loader2 className="h-4 w-4 animate-spin" />}{children}
    </button>
  )
}

export const input = 'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-orange-400 focus:ring-4 focus:ring-orange-100 disabled:bg-slate-50'
export function Field({ label, hint, children, className = '' }: { label: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return <label className={`block ${className}`}><span className="mb-1.5 block text-xs font-semibold text-slate-700">{label}</span>{children}{hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}</label>
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: string; count?: number }[] }) {
  return (
    <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
      {items.map((t) => (
        <button key={t.id} onClick={() => onChange(t.id)} aria-pressed={value === t.id} className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${value === t.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
          {t.label}{t.count != null && <span className={`ml-1.5 rounded-full px-1.5 text-[11px] ${value === t.id ? 'bg-white/20' : 'bg-slate-200 text-slate-600'}`}>{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

export function Table({ head, children, empty, loading }: { head: React.ReactNode[]; children: React.ReactNode; empty?: React.ReactNode; loading?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead><tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{head.map((h, i) => <th key={i} className="whitespace-nowrap px-4 py-3 first:pl-5 last:pr-5">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
      {loading && <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>}
      {!loading && empty}
    </div>
  )
}
export const td = 'px-4 py-3 align-middle first:pl-5 last:pr-5'

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-5 py-12 text-center text-sm text-slate-500">{children}</p>
}

/** Page numbers under a list. Hidden when everything fits on one page, unless `always`. */
export function Pager({ page, total, pageSize, onPage, always }: { page: number; total: number; pageSize: number; onPage: (p: number) => void; always?: boolean }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  if (!total || (pages <= 1 && !always)) return null
  const near = Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 1)
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 text-sm text-slate-500">
      <span className="tabular-nums">{(page - 1) * pageSize + 1}–{Math.min(total, page * pageSize)} of {total.toLocaleString('en-US')}</span>
      <span className="flex items-center gap-1">
        <Btn small variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></Btn>
        <span className="px-2 tabular-nums sm:hidden">{page} / {pages}</span>
        {near.map((n, i) => (
          <span key={n} className="hidden items-center sm:flex">
            {i > 0 && n - near[i - 1] > 1 && <span className="px-1.5">…</span>}
            <button type="button" onClick={() => onPage(n)} aria-label={`Page ${n}`} aria-current={n === page ? 'page' : undefined} className={`h-8 min-w-8 rounded-lg px-2 text-sm font-semibold tabular-nums transition ${n === page ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{n}</button>
          </span>
        ))}
        <Btn small variant="secondary" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></Btn>
      </span>
    </nav>
  )
}

export function Drawer({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode }) {
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-[80] flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <button aria-label="Close" onClick={onClose} className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]" />
      <div className="relative flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4"><h2 className="text-lg font-bold">{title}</h2><button onClick={onClose} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-slate-100"><X className="h-5 w-5" /></button></div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-5 py-3">{footer}</div>}
      </div>
    </div>
  )
}

export function Notice({ tone, children }: { tone: 'ok' | 'error' | 'info'; children: React.ReactNode }) {
  const t = { ok: 'bg-emerald-50 text-emerald-800 ring-emerald-200', error: 'bg-red-50 text-red-700 ring-red-200', info: 'bg-sky-50 text-sky-800 ring-sky-200' }[tone]
  return <p role={tone === 'error' ? 'alert' : 'status'} className={`rounded-xl px-4 py-3 text-sm ring-1 ring-inset ${t}`}>{children}</p>
}

export function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition disabled:opacity-50 ${on ? 'bg-emerald-500' : 'bg-slate-300'}`}>
      <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition ${on ? 'translate-x-[22px]' : 'translate-x-0.5'}`} />
    </button>
  )
}
