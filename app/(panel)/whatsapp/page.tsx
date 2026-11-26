"use client"

/** WhatsApp: set-up status, required templates, offers campaigns (opted-in customers only), recent messages. */
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { CheckCircle2, Megaphone, RefreshCw, Send, Users, XCircle } from 'lucide-react'
import { Badge, Btn, Card, Empty, Field, Notice, PageHeader, Stat, Table, input, send, td, when, useAdmin } from '@/components/kit'
import { CampaignHistory, ProgressBar, runCampaign, type CampaignRow, type Progress } from '@/components/campaigns'

type Tpl = { name: string; status: string; category: string; language: string; components: { type: string; format?: string; text?: string; buttons?: { type: string; text: string; url?: string }[] }[] }
type Status = {
  configured: boolean; webhook: { verifyToken: boolean; appSecret: boolean }; templatesError: string | null
  required: { name: string; status: string }[]; marketingTemplates: Tpl[]; audience: { orderUpdates: number; offers: number }
  recent: { phone: string; kind: string; template: string | null; ref: string | null; status: string; error: string | null; created_at: string }[]
  campaigns: CampaignRow[]
}
const tone = (s: string) => (s === 'APPROVED' || s === 'read' || s === 'delivered' || s === 'sent' ? 'green' : s === 'MISSING' || s === 'REJECTED' || s === 'failed' ? 'red' : 'orange') as 'green' | 'red' | 'orange'

export default function WhatsAppPage() {
  const { data, loading, error, reload } = useAdmin<Status>('/api/whatsapp')
  const [tplName, setTplName] = useState('')
  const [body, setBody] = useState<string[]>([])
  const [header, setHeader] = useState('')
  const [button, setButton] = useState('')
  const [testPhone, setTestPhone] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [progress, setProgress] = useState<Progress | null>(null)

  const tpl = useMemo(() => data?.marketingTemplates.find((t) => t.name === tplName) || null, [data, tplName])
  const bodyText = tpl?.components.find((c) => c.type === 'BODY')?.text || ''
  const slots = [...new Set([...bodyText.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])))].sort((a, b) => a - b)
  const media = tpl?.components.find((c) => c.type === 'HEADER' && ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(c.format || ''))?.format
  const urlBtn = tpl?.components.find((c) => c.type === 'BUTTONS')?.buttons?.find((x) => x.type === 'URL' && /\{\{1\}\}/.test(x.url || ''))
  const preview = bodyText.replace(/\{\{(\d+)\}\}/g, (_, n) => (body[Number(n) - 1] || `{{${n}}}`).replace(/\{name\}/gi, 'Asha'))

  const run = async (mode: 'count' | 'test' | 'send') => {
    if (mode === 'send' && !confirm(`Send this to all ${data?.audience.offers ?? ''} customers who opted in to WhatsApp offers?`)) return
    setBusy(mode); setMsg(null); setProgress(null)
    const message = { template: tplName, body: slots.map((n) => body[n - 1] || ''), header, button }
    try {
      if (mode === 'send') {
        const p = await runCampaign('/api/whatsapp/campaign', { ...message, mode }, setProgress)
        setMsg({ tone: 'ok', text: `Finished: ${p.sent} sent${p.failed ? `, ${p.failed} failed (see recent messages)` : ''}.` })
        reload()
        return
      }
      const d = await send<{ recipients?: number; sent?: number; error?: string }>('/api/whatsapp/campaign', 'POST', { ...message, mode, ...(mode === 'test' ? { testPhone } : {}) })
      setMsg({ tone: 'ok', text: mode === 'count' ? `${d.recipients} customers would get it.` : d.sent ? 'Test sent. Check the phone.' : `Test not sent: ${d.error}` })
      if (mode === 'test') reload()
    } catch (e) {
      setMsg({ tone: 'error', text: `${e instanceof Error ? e.message : 'Failed'}${mode === 'send' ? ' You can continue it from Campaigns below; nobody gets it twice.' : ''}` })
      if (mode === 'send') reload()
    } finally { setBusy(null) }
  }

  if (error) return <Notice tone="error">{error}</Notice>
  if (loading && !data) return <div className="h-96 animate-pulse rounded-2xl bg-white" />
  if (!data) return null

  return (
    <>
      <PageHeader title="WhatsApp" text={<>Order messages go out automatically. Campaigns are for offers and news, and only reach customers who opted in. <Link href="/offers" className="font-semibold text-orange-600 hover:underline">Price offers →</Link></>}>
        <Btn onClick={reload}><RefreshCw className="h-4 w-4" /> Refresh</Btn>
      </PageHeader>
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="API" tone={data.configured ? 'emerald' : 'red'} icon={data.configured ? <CheckCircle2 className="h-5 w-5" /> : <XCircle className="h-5 w-5" />} value={data.configured ? 'Connected' : 'Not set up'} hint={`Webhook: ${data.webhook.verifyToken && data.webhook.appSecret ? 'ready' : 'add verify token + app secret'}`} />
        <Stat label="Order updates opt-in" icon={<Users className="h-5 w-5" />} value={data.audience.orderUpdates} />
        <Stat label="Offers opt-in" icon={<Megaphone className="h-5 w-5" />} value={data.audience.offers} />
      </div>

      <div className="mt-5 space-y-5">
        <Card title="Order message templates">
          <p className="text-sm text-slate-500">Create these in WhatsApp Manager with exactly these names (texts in docs/WHATSAPP_TEMPLATES.md). Messages start once Meta approves them.</p>
          {data.templatesError && <p className="mt-2 text-sm text-amber-700">{data.templatesError}</p>}
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {data.required.map((r) => <li key={r.name} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2 text-sm"><span className="truncate font-mono">{r.name}</span><Badge tone={tone(r.status)}>{r.status}</Badge></li>)}
          </ul>
        </Card>

        <Card title="Offers campaign">
          <p className="text-sm text-slate-500">Uses an approved MARKETING template. Customers can reply STOP. Write <span className="font-mono">{'{name}'}</span> to use each customer&apos;s first name.</p>
          <div className="mt-4 grid gap-5 lg:grid-cols-2">
            <div className="space-y-3">
              <Field label="Template">
                <select value={tplName} onChange={(e) => { setTplName(e.target.value); setBody([]); setHeader(''); setButton('') }} className={input}>
                  <option value="">Choose…</option>
                  {data.marketingTemplates.map((t) => <option key={t.name + t.language} value={t.name} disabled={t.status !== 'APPROVED'}>{t.name} ({t.language}){t.status !== 'APPROVED' ? ` · ${t.status}` : ''}</option>)}
                </select>
              </Field>
              {media && <Field label={`${media.toLowerCase()} link (https)`}><input value={header} onChange={(e) => setHeader(e.target.value)} placeholder="https://…" className={input} /></Field>}
              {slots.map((n) => <Field key={n} label={`Text {{${n}}}`}><input value={body[n - 1] || ''} onChange={(e) => setBody((b) => { const c = [...b]; c[n - 1] = e.target.value; return c })} className={input} /></Field>)}
              {urlBtn && <Field label={`Button link ending (${urlBtn.url})`}><input value={button} onChange={(e) => setButton(e.target.value)} placeholder="e.g. products/270" className={input} /></Field>}
            </div>
            <div>
              <p className="mb-1.5 text-sm font-semibold">Preview</p>
              <div className="rounded-2xl bg-[#e7ffdb] p-4 text-sm leading-6 text-slate-800">
                {tpl ? <p className="whitespace-pre-line">{preview}</p> : <p className="text-slate-500">Choose a template.</p>}
                {urlBtn && <p className="mt-3 border-t border-emerald-200 pt-2 text-center font-semibold text-sky-700">{urlBtn.text}</p>}
              </div>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Btn busy={busy === 'count'} disabled={!tplName || !!busy} onClick={() => run('count')}><Users className="h-4 w-4" /> Count</Btn>
            <span className="flex items-center gap-2"><input value={testPhone} onChange={(e) => setTestPhone(e.target.value)} aria-label="Test phone" placeholder="Test phone 07…" className={`${input} w-40`} /><Btn busy={busy === 'test'} disabled={!tplName || !!busy} onClick={() => run('test')}>Send test</Btn></span>
            <Btn variant="primary" busy={busy === 'send'} disabled={!tplName || !!busy || !data.configured} onClick={() => run('send')}><Send className="h-4 w-4" /> Send to {data.audience.offers}</Btn>
          </div>
          {progress && <div className="mt-3"><ProgressBar p={progress} /></div>}
          {msg && <div className="mt-3"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
        </Card>

        <CampaignHistory rows={data.campaigns || []} url="/api/whatsapp/campaign" onDone={reload} />

        <Card title="Recent messages" pad={false}>
          <Table head={['When', 'To', 'Message', 'Ref', 'Status']} empty={data.recent.length === 0 ? <Empty>Nothing sent yet.</Empty> : null}>
            {data.recent.map((m, i) => (
              <tr key={i}>
                <td className={`${td} whitespace-nowrap text-slate-500`}>{when(m.created_at)}</td>
                <td className={`${td} font-mono text-xs`}>{m.phone}</td>
                <td className={td}>{m.template || m.kind}</td>
                <td className={`${td} text-xs text-slate-500`}>{m.ref}</td>
                <td className={td}><span title={m.error || ''}><Badge tone={tone(m.status)}>{m.status}</Badge></span></td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
    </>
  )
}
