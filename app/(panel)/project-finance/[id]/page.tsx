"use client"

/** One project's finance (owners only): budget per cost type against what was spent, spending and its money in & out. */
import { Suspense, use, useState } from 'react'
import Link from 'next/link'
import { ExternalLink } from 'lucide-react'
import { Badge, Btn, Card, Notice, PageHeader, Stat, input, send, tsh, useAdmin } from '@/components/kit'
import { FinanceLedger } from '@/components/finance-ledger'
import { ProjectSpendingForm } from '@/components/project-spending-form'
import { COST_KINDS, COST_LABEL, STAGE_LABEL, type CostKind, type Stage } from '@/lib/projects'
import { budgetState, type FinanceData } from '@/lib/project-finance'

export default function ProjectFinanceOne({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  return <Suspense fallback={null}><One id={id} /></Suspense>
}

const TONE = { over: 'red', near: 'orange', ok: 'green', none: 'slate' } as const

function One({ id }: { id: string }) {
  const { data, error, reload } = useAdmin<FinanceData>(`/api/project-finance?project=${encodeURIComponent(id)}`)
  const p = data?.projects[0]
  const [edit, setEdit] = useState<Record<CostKind, string> | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  const startEdit = () => p && setEdit(Object.fromEntries(COST_KINDS.map((k) => [k, p.budget[k] ? String(p.budget[k]) : ''])) as Record<CostKind, string>)
  const saveBudget = async () => {
    if (!edit || !p) return
    setBusy(true); setMsg(null)
    try {
      await send('/api/project-finance/budgets', 'POST', { project_id: p.id, budgets: Object.fromEntries(COST_KINDS.map((k) => [k, Number(edit[k]) || 0])) })
      setEdit(null); setMsg({ tone: 'ok', text: 'Budget saved.' }); reload()
    } catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Could not save' }) } finally { setBusy(false) }
  }

  if (error) return <Notice tone="error">{error}</Notice>
  if (!p) return <div className="h-64 animate-pulse rounded-2xl bg-white" />
  return (
    <>
      <PageHeader title={p.title || p.client} text={`${p.title ? `${p.client} · ` : ''}${STAGE_LABEL[p.stage as Stage] || p.stage} · started ${new Date(`${p.start}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`} back={{ href: '/project-finance', label: 'Project finance' }}>
        <Link href={`/projects/${p.id}`}><Btn><ExternalLink className="h-4 w-4" /> Open project</Btn></Link>
      </PageHeader>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Stat label="Invoiced" value={tsh(p.invoiced)} hint={`${p.invoices} invoice${p.invoices === 1 ? '' : 's'}`} />
        <Stat label="Received" value={tsh(p.received)} tone="emerald" />
        <Stat label="Still owed" value={tsh(p.owed)} tone="orange" />
        <Stat label="Spent" value={tsh(p.spent)} hint={p.budgetTotal ? `of ${tsh(p.budgetTotal)} budget` : 'no budget'} tone="red" />
        <Stat label="Profit" value={tsh(p.profit)} hint="invoiced − spent" tone={p.profit < 0 ? 'red' : 'emerald'} />
        <Stat label="Cash in hand" value={tsh(p.cash)} hint="received − spent" tone={p.cash < 0 ? 'red' : 'sky'} />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Card title="Budget against spent" action={edit ? null : <Btn small onClick={startEdit}>{p.budgetTotal ? 'Change budget' : 'Set budget'}</Btn>}>
          {msg && <div className="mb-3"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
          <ul className="space-y-3">
            {COST_KINDS.map((k) => {
              const spent = p.spentBy[k], budget = p.budget[k], st = budgetState(spent, budget)
              return (
                <li key={k} className="text-sm">
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">{COST_LABEL[k]}</span>
                    {edit ? (
                      <input className={`${input} w-40 py-1.5 text-right`} inputMode="decimal" aria-label={`${COST_LABEL[k]} budget`} placeholder="no budget"
                        value={edit[k]} onChange={(e) => setEdit((x) => x && { ...x, [k]: e.target.value.replace(/[^0-9.]/g, '') })} />
                    ) : (
                      <span className="flex items-center gap-2 tabular-nums text-slate-600">{tsh(spent)}{budget ? ` of ${tsh(budget)}` : ''}{st !== 'none' && <Badge tone={TONE[st]}>{st === 'over' ? `${tsh(spent - budget)} over` : st === 'near' ? '90%+' : `${tsh(budget - spent)} left`}</Badge>}</span>
                    )}
                  </div>
                  {!edit && budget > 0 && (
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${COST_LABEL[k]}: ${Math.round((spent / budget) * 100)}% of budget`}>
                      <div className={`h-full ${st === 'over' ? 'bg-red-500' : st === 'near' ? 'bg-orange-500' : 'bg-emerald-500'}`} style={{ width: `${Math.min(100, (spent / budget) * 100)}%` }} />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
          {edit && (
            <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
              <Btn onClick={() => setEdit(null)}>Cancel</Btn>
              <Btn variant="primary" busy={busy} onClick={saveBudget}>Save budget</Btn>
            </div>
          )}
          {!edit && !p.budgetTotal && <p className="mt-3 text-xs text-slate-500">Set a budget per cost type to see what is left and get a warning when spending goes over.</p>}
        </Card>
        <Card title="Record spending" className="self-start"><ProjectSpendingForm projectId={p.id} onSaved={reload} /></Card>
      </div>

      <div className="mt-5">
        <FinanceLedger entries={data!.ledger} showProject={false} fileName={`project-${(p.title || p.client).replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-money.xlsx`} onChanged={reload} />
      </div>
    </>
  )
}
