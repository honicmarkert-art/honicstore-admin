"use client"

/** Newsletter: audience (double opt-in), campaign composer (count / test / send), latest sent emails. */
import { useState } from 'react'
import Link from 'next/link'
import { MailCheck, MailQuestion, MailX, Send, Sparkles, Users } from 'lucide-react'
import { Badge, Btn, Card, Empty, Field, Notice, PageHeader, Stat, Table, input, send, td, when, useAdmin } from '@/components/kit'
import { CampaignHistory, ProgressBar, runCampaign, type CampaignRow, type Progress } from '@/components/campaigns'

type Res = {
  audience: { confirmed: number; waiting: number; unsubscribed: number }
  recent: { email_type: string; subject: string | null; status: string; created_at: string }[]
  campaigns: CampaignRow[]
}
const blank = { subject: '', preheader: '', title: '', message: '', ctaLabel: '', ctaUrl: '', testEmail: '' }

export default function EmailPage() {
  const { data, error, reload } = useAdmin<Res>('/api/email')
  const [f, setF] = useState(blank)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(null)
  const [progress, setProgress] = useState<Progress | null>(null)
  const ready = f.subject.trim().length >= 3 && f.title.trim().length >= 3 && f.message.trim().length >= 10

  const run = async (mode: 'count' | 'test' | 'send') => {
    if (mode === 'send' && !confirm(`Send “${f.subject}” to all ${data?.audience.confirmed ?? ''} confirmed subscribers?`)) return
    setBusy(mode); setMsg(null); setProgress(null)
    const message = { subject: f.subject, preheader: f.preheader, title: f.title, message: f.message, ctaLabel: f.ctaLabel.trim() || undefined, ctaUrl: f.ctaUrl.trim() || undefined }
    try {
      if (mode === 'send') {
        const p = await runCampaign('/api/marketing/send', { ...message, mode }, setProgress)
        setMsg({ tone: 'ok', text: `Finished: ${p.sent} sent${p.skipped ? `, ${p.skipped} skipped (unsubscribed)` : ''}${p.failed ? `, ${p.failed} failed` : ''}.` })
        setF(blank)
        reload()
        return
      }
      const d = await send<{ recipients?: number; sent?: number; note?: string; error?: string }>('/api/marketing/send', 'POST', { ...message, mode, ...(mode === 'test' ? { testEmail: f.testEmail.trim() } : {}) })
      if (mode === 'count') setMsg({ tone: 'info', text: `${d.recipients} confirmed subscribers would get it.` })
      else setMsg(d.sent ? { tone: 'ok', text: 'Test sent. Check the inbox.' } : { tone: 'error', text: d.note || d.error || 'Test not sent.' })
    } catch (e) {
      setMsg({ tone: 'error', text: `${e instanceof Error ? e.message : 'Failed'}${mode === 'send' ? ' You can continue it from Campaigns below; nobody gets it twice.' : ''}` })
      if (mode === 'send') reload()
    } finally { setBusy(null) }
  }

  return (
    <>
      <PageHeader title="Email newsletter" text="Only people who subscribed and confirmed by email get offers. Every email has a one-click unsubscribe. Order emails are sent automatically and are not affected.">
        <Link href="/email/offer" className="inline-flex items-center gap-2 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-orange-600"><Sparkles className="h-4 w-4" /> Design an offer email</Link>
      </PageHeader>
      {error && <div className="mb-4"><Notice tone="error">{error}</Notice></div>}
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Confirmed" tone="emerald" icon={<MailCheck className="h-5 w-5" />} value={data?.audience.confirmed ?? '—'} hint="Will receive campaigns" />
        <Stat label="Waiting to confirm" icon={<MailQuestion className="h-5 w-5" />} value={data?.audience.waiting ?? '—'} hint="Have not clicked the link yet" />
        <Stat label="Unsubscribed" icon={<MailX className="h-5 w-5" />} value={data?.audience.unsubscribed ?? '—'} />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card title="New campaign">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Subject line"><input value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} maxLength={120} placeholder="Karibu offers this week" className={input} /></Field>
            <Field label="Inbox preview text (optional)"><input value={f.preheader} onChange={(e) => setF({ ...f, preheader: e.target.value })} maxLength={160} className={input} /></Field>
            <Field label="Heading" className="sm:col-span-2"><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={120} className={input} /></Field>
            <Field label="Message" hint="Plain text. Leave an empty line between paragraphs." className="sm:col-span-2"><textarea value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} rows={8} maxLength={5000} className={input} /></Field>
            <Field label="Button text (optional)"><input value={f.ctaLabel} onChange={(e) => setF({ ...f, ctaLabel: e.target.value })} maxLength={40} placeholder="Shop now" className={input} /></Field>
            <Field label="Button link (https)"><input value={f.ctaUrl} onChange={(e) => setF({ ...f, ctaUrl: e.target.value })} placeholder="https://honiccompanystore.com/products" className={input} /></Field>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
            <Btn busy={busy === 'count'} disabled={!ready || !!busy} onClick={() => run('count')}><Users className="h-4 w-4" /> Count</Btn>
            <span className="flex w-full items-center gap-2 sm:w-auto"><input value={f.testEmail} onChange={(e) => setF({ ...f, testEmail: e.target.value })} aria-label="Test email" placeholder="you@honiccompanystore.com" className={`${input} min-w-0 flex-1 sm:w-60 sm:flex-none`} /><Btn busy={busy === 'test'} disabled={!ready || !f.testEmail || !!busy} onClick={() => run('test')}>Send test</Btn></span>
            <Btn variant="primary" busy={busy === 'send'} disabled={!ready || !!busy || !data?.audience.confirmed} onClick={() => run('send')}><Send className="h-4 w-4" /> Send to {data?.audience.confirmed ?? 0}</Btn>
          </div>
          <p className="mt-2 text-xs text-slate-500">Tests go to a @honiccompanystore.com address that is itself a confirmed subscriber.</p>
          {progress && <div className="mt-3"><ProgressBar p={progress} /></div>}
          {msg && <div className="mt-3"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
        </Card>

        <div className="space-y-5">
        <CampaignHistory rows={data?.campaigns || []} url="/api/marketing/send" onDone={reload} />
        <Card title="Latest emails" pad={false}>
          <Table head={['Email', 'Status']} empty={data && data.recent.length === 0 ? <Empty>Nothing sent yet.</Empty> : null} loading={!data && !error}>
            {data?.recent.map((r, i) => (
              <tr key={i}>
                <td className={td}><span className="line-clamp-1 font-medium">{r.subject || r.email_type}</span><span className="block text-xs text-slate-500">{r.email_type.replace(/_/g, ' ')} · {when(r.created_at)}</span></td>
                <td className={td}><Badge tone={r.status === 'sent' || r.status === 'delivered' ? 'green' : r.status === 'failed' ? 'red' : 'slate'}>{r.status}</Badge></td>
              </tr>
            ))}
          </Table>
        </Card>
        </div>
      </div>
    </>
  )
}
