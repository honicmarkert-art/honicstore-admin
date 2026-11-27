"use client"

import { Suspense, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { AlertTriangle, Plus, Search } from 'lucide-react'
import { Badge, Btn, Card, Drawer, Empty, Field, Notice, Table, input, send, td, tsh, when, useAdmin } from '@/components/kit'
import { useProjectYear } from '@/contexts/project-year-context'
import { CATEGORIES, CATEGORY_LABEL, STAGES, STAGE_BADGE, STAGE_LABEL, type Category, type Stage } from '@/lib/projects'

type Row = {
  id: string; client_name: string; title: string | null; category: Category | null; stage: Stage; due_date: string | null; start_date: string | null
  overdue: boolean; overBudget: boolean; documentCount: number
  money: { invoiced: number; received: number; owed: number; spentTotal: number; margin: number }
}
type Sort = 'recent' | 'due' | 'owed' | 'margin'

function ListInner() {
  const sp = useSearchParams()
  const router = useRouter()
  const y = useProjectYear()
  const year = y?.year || 0
  const { data, error, loading } = useAdmin<{ projects: Row[] }>(y ? `/api/projects${year ? `?year=${year}` : ''}` : null)
  const [q, setQ] = useState('')
  const [stage, setStage] = useState<string>(sp.get('stage') || 'open')
  const [category, setCategory] = useState<string>(sp.get('category') || '')
  const [sort, setSort] = useState<Sort>('recent')
  const [adding, setAdding] = useState(sp.get('new') === '1')

  // the list is small (one row per project), so filtering is instant in the browser
  const rows = useMemo(() => {
    const term = q.trim().toLowerCase()
    const list = (data?.projects || []).filter((p) =>
      (stage === 'all' || (stage === 'open' ? ['quoted', 'in_progress', 'testing'].includes(p.stage) : p.stage === stage)) &&
      (!category || (category === 'none' ? !p.category : p.category === category)) &&
      (!term || `${p.client_name} ${p.title || ''}`.toLowerCase().includes(term)))
    const by: Record<Sort, (a: Row, b: Row) => number> = {
      recent: () => 0,
      due: (a, b) => String(a.due_date || '9999').localeCompare(String(b.due_date || '9999')),
      owed: (a, b) => b.money.owed - a.money.owed,
      margin: (a, b) => a.money.margin - b.money.margin,
    }
    return [...list].sort(by[sort])
  }, [data, q, stage, category, sort])
  const sel = `${input} w-auto py-2`

  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-bold tracking-tight">Projects</h1><p className="mt-1 text-sm text-slate-500">{data ? `${rows.length} of ${data.projects.length} projects` : 'Every project with its stage and money.'}</p></div>
        <Btn variant="primary" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> New project</Btn>
      </div>
      <Card pad={false}>
        <div className="flex flex-wrap gap-2 border-b border-slate-100 p-4">
          <label className="relative min-w-[200px] flex-1"><span className="sr-only">Search</span><Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Client or project title" className={`${input} pl-10`} /></label>
          <select aria-label="Stage" className={sel} value={stage} onChange={(e) => setStage(e.target.value)}>
            <option value="open">Open (quoted, in progress, testing)</option><option value="all">All stages</option>
            {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
          </select>
          <select aria-label="Category" className={sel} value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories</option>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}<option value="none">No category</option>
          </select>
          <select aria-label="Sort" className={sel} value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="recent">Newest first</option><option value="due">Due date</option><option value="owed">Most owed</option><option value="margin">Lowest margin</option>
          </select>
        </div>
        {error && <p className="px-5 py-3 text-sm text-red-600">{error}</p>}

        <ul className="divide-y divide-slate-100 md:hidden">
          {loading && !data && <li className="h-40 animate-pulse bg-slate-50" />}
          {data && rows.length === 0 && <li><Empty>No projects match.</Empty></li>}
          {rows.map((p) => (
            <li key={p.id}><Link href={`/projects/${p.id}`} className="block px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0"><b className="block truncate">{p.title || p.client_name}</b>{p.title && <span className="block truncate text-xs text-slate-500">{p.client_name}</span>}</span>
                <Badge tone={STAGE_BADGE[p.stage]}>{STAGE_LABEL[p.stage]}</Badge>
              </div>
              <span className="mt-1.5 flex flex-wrap gap-x-3 text-xs text-slate-600 tabular-nums">
                <span>{tsh(p.money.invoiced)}</span>{p.money.owed > 0 && <span className="text-orange-600">{tsh(p.money.owed)} owed</span>}<span>spent {tsh(p.money.spentTotal)}</span>
                {p.overdue && <span className="text-red-600">overdue</span>}
              </span>
            </Link></li>
          ))}
        </ul>
        <div className="hidden md:block">
          <Table head={['Project', 'Stage', 'Due', 'Invoiced', 'Received', 'Spent', 'Margin']} loading={loading && !data} empty={data && rows.length === 0 ? <Empty>No projects match.</Empty> : null}>
            {rows.map((p) => (
              <tr key={p.id} onClick={() => router.push(`/projects/${p.id}`)} className="cursor-pointer hover:bg-slate-50">
                <td className={td}><Link href={`/projects/${p.id}`} className="font-semibold text-slate-900 hover:text-orange-600">{p.title || p.client_name}</Link><span className="block text-xs text-slate-500">{p.title ? `${p.client_name} · ` : ''}{p.category ? CATEGORY_LABEL[p.category] : 'No category'} · {p.documentCount} doc{p.documentCount === 1 ? '' : 's'}</span></td>
                <td className={td}><Badge tone={STAGE_BADGE[p.stage]}>{STAGE_LABEL[p.stage]}</Badge></td>
                <td className={`${td} whitespace-nowrap ${p.overdue ? 'font-semibold text-red-600' : 'text-slate-500'}`}>{p.overdue && <AlertTriangle className="mr-1 inline h-3.5 w-3.5" />}{when(p.due_date, false)}</td>
                <td className={`${td} tabular-nums`}>{tsh(p.money.invoiced)}</td>
                <td className={`${td} tabular-nums`}>{tsh(p.money.received)}{p.money.owed > 0 && <span className="block text-xs text-orange-600">{tsh(p.money.owed)} owed</span>}</td>
                <td className={`${td} tabular-nums ${p.overBudget ? 'font-semibold text-red-600' : ''}`}>{tsh(p.money.spentTotal)}</td>
                <td className={`${td} tabular-nums ${p.money.margin < 0 ? 'text-red-600' : ''}`}>{tsh(p.money.margin)}</td>
              </tr>
            ))}
          </Table>
        </div>
      </Card>
      {adding && <NewProject onClose={() => setAdding(false)} onCreated={(id) => router.push(`/projects/${id}`)} />}
    </>
  )
}

function NewProject({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [f, setF] = useState({ client_name: '', title: '', category: '', client_phone: '', institution: '', due_date: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }))
  const save = async () => {
    setBusy(true); setErr(null)
    try { const r = await send<{ id: string }>('/api/projects', 'POST', { ...f, category: f.category || null }); onCreated(r.id) } catch (e) { setErr(e instanceof Error ? e.message : 'Failed'); setBusy(false) }
  }
  return (
    <Drawer open onClose={onClose} title="New project" footer={<><Btn onClick={onClose}>Cancel</Btn><Btn variant="primary" busy={busy} disabled={f.client_name.trim().length < 2} onClick={save}>Create project</Btn></>}>
      <div className="space-y-4">
        {err && <Notice tone="error">{err}</Notice>}
        <Notice tone="info">Invoices you make for this client in New invoice join the project by themselves (same client name).</Notice>
        <Field label="Client name"><input className={input} value={f.client_name} maxLength={200} onChange={(e) => set('client_name', e.target.value)} /></Field>
        <Field label="Project title (optional)"><input className={input} value={f.title} maxLength={200} placeholder="e.g. Smart irrigation system" onChange={(e) => set('title', e.target.value)} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category"><select className={input} value={f.category} onChange={(e) => set('category', e.target.value)}><option value="">—</option>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select></Field>
          <Field label="Due date"><input type="date" className={input} value={f.due_date} onChange={(e) => set('due_date', e.target.value)} /></Field>
          <Field label="Phone"><input className={input} inputMode="tel" value={f.client_phone} maxLength={40} onChange={(e) => set('client_phone', e.target.value)} /></Field>
          <Field label="Institution"><input className={input} value={f.institution} maxLength={200} placeholder="e.g. DIT, UDSM" onChange={(e) => set('institution', e.target.value)} /></Field>
        </div>
      </div>
    </Drawer>
  )
}

export default function ProjectsListPage() {
  return <Suspense fallback={null}><ListInner /></Suspense>
}
