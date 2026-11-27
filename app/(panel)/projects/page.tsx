"use client"

import Link from 'next/link'
import { AlertTriangle, ArrowRight, CalendarClock, CheckCircle2, FolderKanban, Plus, TrendingDown, Wallet } from 'lucide-react'
import { Btn, Card, Empty, Stat, tsh, when, useAdmin } from '@/components/kit'
import { useProjectYear } from '@/contexts/project-year-context'
import { projectYearSpan } from '@/lib/project-year'
import { CATEGORY_LABEL, COST_LABEL, STAGE_LABEL, type Category, type CostKind, type Stage } from '@/lib/projects'

type Pick = { id: string; client: string; title: string | null; stage: Stage; due: string | null; owed: number; spent: number; invoiced: number }
type Overview = {
  totals: { projects: number; open: number; invoiced: number; received: number; owed: number; spent: number; margin: number; cash: number
    planned: { component: number; prototype: number; service: number }; spentBy: Record<CostKind, number> }
  stages: { stage: Stage; count: number }[]
  categories: { category: Category | null; count: number; invoiced: number; received: number }[]
  phases: { phase: number; label: string; amount: number; paid: number; due: number }[]
  attention: { overdue: Pick[]; overBudget: Pick[]; owedDelivered: Pick[]; dueSoon: Pick[] }
  recentCosts: { id: string; project_id: string; kind: CostKind; amount: number; spent_on: string; note: string; client: string; title: string | null }[]
}

const STAGE_TONE: Record<Stage, string> = { quoted: 'bg-slate-400', in_progress: 'bg-sky-500', testing: 'bg-violet-500', delivered: 'bg-emerald-500', closed: 'bg-slate-700', cancelled: 'bg-red-300' }
const name = (p: { client: string; title: string | null }) => p.title || p.client

export default function ProjectsOverview() {
  const y = useProjectYear()
  const year = y?.year || 0
  const { data, error } = useAdmin<Overview>(y ? `/api/projects?view=overview${year ? `&year=${year}` : ''}` : null)
  const t = data?.totals
  const staged = (data?.stages || []).reduce((a, s) => a + s.count, 0) || 1

  const list = (title: string, icon: React.ReactNode, rows: Pick[] | undefined, line: (p: Pick) => React.ReactNode, empty: string) => (
    <Card title={<span className="flex items-center gap-2">{icon}{title}</span>}>
      {!rows ? <div className="h-24 animate-pulse rounded-xl bg-slate-100" /> : rows.length === 0 ? <p className="py-2 text-sm text-slate-500">{empty}</p> : (
        <ul className="-mx-2 space-y-0.5">
          {rows.map((p) => (
            <li key={p.id}><Link href={`/projects/${p.id}`} className="flex items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-slate-50">
              <span className="min-w-0 flex-1"><b className="block truncate">{name(p)}</b><span className="block truncate text-xs text-slate-500">{p.title ? `${p.client} · ` : ''}{STAGE_LABEL[p.stage]}</span></span>
              <span className="shrink-0 text-right text-xs tabular-nums">{line(p)}</span>
            </Link></li>
          ))}
        </ul>
      )}
    </Card>
  )

  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Honic Projects</h1>
          <p className="mt-1 text-sm text-slate-500">{year ? `Projects started in ${projectYearSpan(year)} (1 Sep – 31 Oct).` : 'All project years.'} Money comes from project invoices, their payments and each project&apos;s cost lines.</p>
        </div>
        <Link href="/projects/list?new=1"><Btn variant="primary"><Plus className="h-4 w-4" /> New project</Btn></Link>
      </div>
      {error && <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Projects" value={t ? t.projects : '…'} hint={t ? `${t.open} open` : ''} icon={<FolderKanban className="h-4 w-4" />} href="/projects/list" />
        <Stat label="Invoiced" value={t ? tsh(t.invoiced) : '…'} hint={t ? `${tsh(t.received)} received` : ''} icon={<Wallet className="h-4 w-4" />} tone="emerald" />
        <Stat label="Still owed" value={t ? tsh(t.owed) : '…'} icon={<Wallet className="h-4 w-4" />} tone="orange" href="/documents?scope=project&kind=invoice&status=owed" />
        <Stat label="Margin" value={t ? tsh(t.margin) : '…'} hint={t ? `invoiced − ${tsh(t.spent)} spent · cash ${tsh(t.cash)}` : ''} icon={<TrendingDown className="h-4 w-4" />} tone={t && t.margin < 0 ? 'red' : 'sky'} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card title="Stages">
          {!data ? <div className="h-24 animate-pulse rounded-xl bg-slate-100" /> : (
            <>
              <div className="flex h-3 overflow-hidden rounded-full bg-slate-100" role="img" aria-label="Projects by stage">
                {data.stages.filter((s) => s.count).map((s) => <span key={s.stage} className={STAGE_TONE[s.stage]} style={{ width: `${(s.count / staged) * 100}%` }} />)}
              </div>
              <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {data.stages.map((s) => (
                  <li key={s.stage}><Link href={`/projects/list?stage=${s.stage}`} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50"><span className={`h-2.5 w-2.5 rounded-full ${STAGE_TONE[s.stage]}`} />{STAGE_LABEL[s.stage]}<b className="ml-auto tabular-nums">{s.count}</b></Link></li>
                ))}
              </ul>
            </>
          )}
        </Card>
        <Card title="Planned vs spent">
          {!t ? <div className="h-24 animate-pulse rounded-xl bg-slate-100" /> : (
            <ul className="space-y-3 text-sm">
              {(['component', 'prototype', 'service'] as const).map((k) => {
                const planned = t.planned[k], spent = t.spentBy[k]
                const pct = planned > 0 ? Math.min(100, (spent / planned) * 100) : spent > 0 ? 100 : 0
                return (
                  <li key={k}>
                    <div className="flex justify-between"><span>{COST_LABEL[k]}</span><span className="tabular-nums text-slate-600">{tsh(spent)} of {tsh(planned)}</span></div>
                    <div className="mt-1 h-2 rounded-full bg-slate-100"><div className={`h-2 rounded-full ${spent > planned ? 'bg-red-500' : 'bg-orange-400'}`} style={{ width: `${pct}%` }} /></div>
                  </li>
                )
              })}
              {t.spentBy.other > 0 && <li className="flex justify-between text-slate-600"><span>Other costs</span><span className="tabular-nums">{tsh(t.spentBy.other)}</span></li>}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        {list('Overdue', <AlertTriangle className="h-4 w-4 text-red-500" />, data?.attention.overdue, (p) => <span className="text-red-600">due {when(p.due, false)}</span>, 'Nothing overdue.')}
        {list('Delivered, still owed', <Wallet className="h-4 w-4 text-orange-500" />, data?.attention.owedDelivered, (p) => <b className="text-orange-600">{tsh(p.owed)}</b>, 'Every delivered project is paid.')}
        {list('Spent more than invoiced', <TrendingDown className="h-4 w-4 text-red-500" />, data?.attention.overBudget, (p) => <span>{tsh(p.spent)} / {tsh(p.invoiced)}</span>, 'No project is over its invoice.')}
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        {list('Due next', <CalendarClock className="h-4 w-4 text-sky-500" />, data?.attention.dueSoon, (p) => <span>{when(p.due, false)}</span>, 'No open project has a due date.')}
        <Card title="By category">
          {!data ? <div className="h-24 animate-pulse rounded-xl bg-slate-100" /> : (
            <ul className="space-y-2 text-sm">
              {data.categories.filter((c) => c.count).map((c) => (
                <li key={c.category || 'none'}><Link href={`/projects/list?category=${c.category || 'none'}`} className="flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-slate-50">
                  <span>{c.category ? CATEGORY_LABEL[c.category] : 'No category'} <span className="text-slate-500">· {c.count}</span></span>
                  <span className="text-right text-xs tabular-nums">{tsh(c.invoiced)}<span className="block text-slate-500">{tsh(c.received)} in</span></span>
                </Link></li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Latest costs">
          {!data ? <div className="h-24 animate-pulse rounded-xl bg-slate-100" /> : data.recentCosts.length === 0 ? <Empty>No costs recorded.</Empty> : (
            <ul className="-mx-2 space-y-0.5">
              {data.recentCosts.map((c) => (
                <li key={c.id}><Link href={`/projects/${c.project_id}`} className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50">
                  <span className="min-w-0 flex-1"><b className="block truncate">{c.title || c.client}</b><span className="block truncate text-xs text-slate-500">{COST_LABEL[c.kind]} · {when(c.spent_on, false)}{c.note ? ` · ${c.note}` : ''}</span></span>
                  <span className="shrink-0 tabular-nums">{tsh(c.amount)}</span>
                </Link></li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title="Payment plan (all project invoices)" className="mt-5" pad={false}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead><tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-500"><th className="px-5 py-3">Phase</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3 text-right">Paid</th><th className="px-5 py-3 text-right">Due</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.phases || []).map((p) => (
                <tr key={p.phase}><td className="px-5 py-3">{p.phase}. {p.label}</td><td className="px-4 py-3 text-right tabular-nums">{tsh(p.amount)}</td><td className="px-4 py-3 text-right tabular-nums text-emerald-700">{tsh(p.paid)}</td><td className="px-5 py-3 text-right tabular-nums">{p.due > 0 ? <b className="text-orange-600">{tsh(p.due)}</b> : <CheckCircle2 className="ml-auto h-4 w-4 text-emerald-600" />}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">Payments are counted against the phases in order: materials first, then service. <Link href="/projects/list" className="font-semibold text-orange-600">All projects <ArrowRight className="inline h-3 w-3" /></Link></p>
      </Card>
    </>
  )
}
