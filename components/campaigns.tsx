"use client"

/**
 * Campaign sending on the client: starts a campaign, then keeps asking the server for the next batch
 * until everyone has it (each request sends for about 50 seconds). Shows live progress, and lists
 * recent campaigns with "Continue" for any that stopped (closed tab, lost connection).
 */
import { useState } from 'react'
import { Play } from 'lucide-react'
import { Badge, Btn, Card, Empty, send, when } from '@/components/kit'

export type Progress = { campaignId: string; done: boolean; total: number; sent: number; failed: number; skipped: number; remaining: number }
export type CampaignRow = { id: string; title: string; status: 'sending' | 'done'; total: number; sent: number; failed: number; skipped: number; createdAt: string }

/** POST `first` to url, then { mode: 'continue', campaignId } until done. */
export async function runCampaign(url: string, first: Record<string, unknown>, onProgress: (p: Progress) => void): Promise<Progress> {
  let p = await send<Progress>(url, 'POST', first)
  onProgress(p)
  for (let i = 0; !p.done && i < 400; i++) {
    p = await send<Progress>(url, 'POST', { mode: 'continue', campaignId: p.campaignId })
    onProgress(p)
  }
  return p
}

export function ProgressBar({ p }: { p: Progress }) {
  const handled = p.sent + p.failed + p.skipped
  const pct = p.total ? Math.min(100, Math.round((handled / p.total) * 100)) : 100
  return (
    <div className="space-y-1.5" role="status" aria-live="polite">
      <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} /></div>
      <p className="text-xs text-slate-600">{p.done ? 'Finished' : 'Sending… keep this page open'} · {p.sent} sent{p.failed ? ` · ${p.failed} failed` : ''}{p.skipped ? ` · ${p.skipped} skipped` : ''}{!p.done ? ` · ${p.remaining} to go` : ''}</p>
    </div>
  )
}

export function CampaignHistory({ rows, url, onDone }: { rows: CampaignRow[]; url: string; onDone: () => void }) {
  const [busy, setBusy] = useState<string | null>(null)
  const [live, setLive] = useState<Progress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const resume = async (id: string) => {
    setBusy(id); setError(null)
    try { await runCampaign(url, { mode: 'continue', campaignId: id }, setLive); onDone() }
    catch (e) { setError(e instanceof Error ? e.message : 'Failed') } finally { setBusy(null) }
  }
  return (
    <Card title="Campaigns" pad={false}>
      {rows.length === 0 ? <Empty>No campaigns yet.</Empty> : (
        <ul className="divide-y divide-slate-100">
          {rows.map((c) => (
            <li key={c.id} className="space-y-2 px-5 py-3">
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0"><span className="line-clamp-1 text-sm font-semibold">{c.title || c.id}</span><span className="block text-xs text-slate-500">{when(c.createdAt)} · {c.sent} of {c.total} sent{c.failed ? ` · ${c.failed} failed` : ''}{c.skipped ? ` · ${c.skipped} skipped` : ''}</span></span>
                {c.status === 'done' ? <Badge tone="green">Done</Badge> : <Btn small busy={busy === c.id} disabled={!!busy} onClick={() => resume(c.id)}><Play className="h-3.5 w-3.5" /> Continue</Btn>}
              </div>
              {busy === c.id && live && <ProgressBar p={live} />}
            </li>
          ))}
        </ul>
      )}
      {error && <p className="px-5 pb-3 text-sm text-red-600">{error}</p>}
    </Card>
  )
}
