"use client"
/* eslint-disable @next/next/no-img-element -- previews of uploaded / linked images */

/**
 * WhatsApp hub: connection status at a glance, latest conversations (open them in the inbox), every
 * message with its text, offers campaigns (opted-in customers only), templates and the set-up checklist.
 */
import { useMemo, useState } from 'react'
import Link from 'next/link'
import {
  ArrowDownLeft, ArrowUpRight, CheckCircle2, FileText, Inbox, Megaphone, MessageCircle, RefreshCw, Send, Settings2, Users, XCircle,
} from 'lucide-react'
import { Badge, Btn, Card, Empty, Field, Notice, PageHeader, Stat, Tabs, input, send, when, ago, useAdmin } from '@/components/kit'
import { CampaignHistory, ProgressBar, runCampaign, type CampaignRow, type Progress } from '@/components/campaigns'

type Tpl = { name: string; status: string; category: string; language: string; components: { type: string; format?: string; text?: string; buttons?: { type: string; text: string; url?: string }[] }[] }
type Msg = { phone: string; kind: string; template: string | null; ref: string | null; status: string; error: string | null; created_at: string; direction: 'in' | 'out' | null; body: string | null; media_type: string | null }
type Status = {
  configured: boolean; webhook: { verifyToken: boolean; appSecret: boolean }; templatesError: string | null
  required: { name: string; status: string }[]; marketingTemplates: Tpl[]; audience: { orderUpdates: number; offers: number }
  recent: Msg[]; campaigns: CampaignRow[]
  allTemplates: { name: string; status: string; category: string; language: string }[]
  inbox: { unread: number; conversations: number }
}
type Tab = 'messages' | 'offers' | 'templates' | 'setup'

const tone = (s: string) => (s === 'APPROVED' || s === 'read' || s === 'delivered' || s === 'sent' || s === 'received' ? 'green' : s === 'MISSING' || s === 'REJECTED' || s === 'failed' ? 'red' : 'orange') as 'green' | 'red' | 'orange'
const fmtPhone = (p: string) => (/^\d{12}$/.test(p) ? `+${p.slice(0, 3)} ${p.slice(3, 6)} ${p.slice(6, 9)} ${p.slice(9)}` : p)
const LABEL: Record<string, string> = {
  honic_order_paid: 'Payment received + invoice', honic_order_shipped: 'Order shipped', honic_order_ready: 'Ready for pickup', honic_order_delivered: 'Order delivered',
  honic_order_expired: 'Unpaid order cancelled', honic_offer_price: 'Offer answer', honic_import_shipping_price: 'China shipping price', honic_weekly_offer: 'Offer campaign',
}
const what = (m: Msg) => m.body || (m.media_type ? `[${m.media_type}]` : m.template ? LABEL[m.template] || m.template : m.kind)

export default function WhatsAppPage() {
  const { data, loading, error, reload } = useAdmin<Status>('/api/whatsapp')
  const [tab, setTab] = useState<Tab>('messages')
  const [filter, setFilter] = useState<'all' | 'in' | 'out'>('all')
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
  const footer = tpl?.components.find((c) => c.type === 'FOOTER')?.text || ''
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
        setMsg({ tone: 'ok', text: `Finished: ${p.sent} sent${p.failed ? `, ${p.failed} failed (see Messages)` : ''}.` })
        reload(); return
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

  const approved = data.allTemplates.filter((t) => t.status === 'APPROVED').length
  const shown = data.recent.filter((m) => filter === 'all' || (filter === 'in' ? m.direction === 'in' : m.direction !== 'in'))
  const latestChats = [...new Map(data.recent.filter((m) => m.direction === 'in').map((m) => [m.phone, m])).values()].slice(0, 5)

  return (
    <>
      <PageHeader title="WhatsApp" text="Customer chats, automatic order messages and offers on the shop's WhatsApp number.">
        <Btn onClick={reload}><RefreshCw className="h-4 w-4" /> Refresh</Btn>
        <Link href="/inbox" className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700">
          <Inbox className="h-4 w-4" /> Open inbox{data.inbox.unread > 0 && <span className="rounded-full bg-white px-1.5 text-[11px] font-black text-emerald-700">{data.inbox.unread}</span>}
        </Link>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Connection" tone={data.configured ? 'emerald' : 'red'} icon={data.configured ? <CheckCircle2 className="h-5 w-5" /> : <XCircle className="h-5 w-5" />} value={data.configured ? 'Connected' : 'Not set up'} hint={data.webhook.verifyToken && data.webhook.appSecret ? 'Receiving messages' : 'Webhook not ready'} />
        <Stat label="Unread" tone={data.inbox.unread ? 'orange' : 'slate'} icon={<MessageCircle className="h-5 w-5" />} value={data.inbox.unread} hint={`${data.inbox.conversations} conversations`} href="/inbox" />
        <Stat label="Templates approved" icon={<FileText className="h-5 w-5" />} value={`${approved}/${data.allTemplates.length || 0}`} hint="Meta reviews new ones" />
        <Stat label="Opted in" icon={<Users className="h-5 w-5" />} value={data.audience.offers} hint={`${data.audience.orderUpdates} get order updates`} />
      </div>

      {latestChats.length > 0 && (
        <Card title="Latest chats" className="mt-5" action={<Link href="/inbox" className="text-sm font-semibold text-emerald-700 hover:underline">All chats →</Link>}>
          <ul className="divide-y divide-slate-100">
            {latestChats.map((m) => (
              <li key={m.phone}>
                <Link href={`/inbox?phone=${m.phone}`} className="flex items-center gap-3 py-2.5 hover:bg-slate-50">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-700"><MessageCircle className="h-4 w-4" /></span>
                  <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{fmtPhone(m.phone)}</span><span className="block truncate text-sm text-slate-600">{what(m)}</span></span>
                  <span className="shrink-0 text-xs text-slate-400">{ago(m.created_at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="mt-6 mb-4 overflow-x-auto">
        <Tabs value={tab} onChange={setTab} items={[
          { id: 'messages', label: 'Messages' }, { id: 'offers', label: 'Send an offer' },
          { id: 'templates', label: 'Templates', count: data.allTemplates.length }, { id: 'setup', label: 'Set-up' },
        ]} />
      </div>

      {tab === 'messages' && (
        <Card pad={false} title="All messages" action={
          <div className="flex gap-1 text-xs">
            {(['all', 'in', 'out'] as const).map((f) => <button key={f} type="button" onClick={() => setFilter(f)} className={`rounded-full px-2.5 py-1 font-semibold ${filter === f ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}>{f === 'all' ? 'All' : f === 'in' ? 'Received' : 'Sent'}</button>)}
          </div>
        }>
          {shown.length === 0 ? <Empty>No messages yet.</Empty> : (
            <ul className="divide-y divide-slate-100">
              {shown.map((m, i) => {
                const incoming = m.direction === 'in'
                return (
                  <li key={i}>
                    <Link href={`/inbox?phone=${m.phone}`} className="flex items-start gap-3 px-5 py-3 hover:bg-slate-50">
                      <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full ${incoming ? 'bg-emerald-100 text-emerald-700' : 'bg-sky-100 text-sky-700'}`} title={incoming ? 'Received' : 'Sent'}>
                        {incoming ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                          <span className="font-semibold text-slate-700">{fmtPhone(m.phone)}</span>
                          <span>{when(m.created_at)}</span>
                          {m.template && <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-600">{LABEL[m.template] || m.template} · automatic</span>}
                          {m.ref && <span>{m.ref}</span>}
                        </span>
                        <span className="mt-0.5 block whitespace-pre-wrap break-words text-sm text-slate-800">{what(m)}</span>
                        {m.error && <span className="mt-0.5 block text-xs text-red-600">{m.error}</span>}
                      </span>
                      <Badge tone={tone(m.status)}>{m.status}</Badge>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      )}

      {tab === 'offers' && (
        <div className="space-y-5">
          <Card title="Send an offer">
            <p className="text-sm text-slate-500">Uses an approved <b>Marketing</b> template and reaches only customers who opted in ({data.audience.offers}). They can reply STOP. Write <span className="font-mono">{'{name}'}</span> for each customer&apos;s first name.</p>
            <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className="space-y-3">
                <Field label="Template">
                  <select value={tplName} onChange={(e) => { setTplName(e.target.value); setBody([]); setHeader(''); setButton('') }} className={input}>
                    <option value="">Choose…</option>
                    {data.marketingTemplates.map((t) => <option key={t.name + t.language} value={t.name} disabled={t.status !== 'APPROVED'}>{LABEL[t.name] || t.name}{t.status !== 'APPROVED' ? ` · ${t.status.toLowerCase()}` : ''}</option>)}
                  </select>
                </Field>
                {media && <Field label={`${media === 'IMAGE' ? 'Picture' : media.toLowerCase()} link (https)`} hint="Paste a product photo link from the shop"><input value={header} onChange={(e) => setHeader(e.target.value)} placeholder="https://…" className={input} /></Field>}
                {slots.map((n) => <Field key={n} label={`Text ${n}`}><input value={body[n - 1] || ''} onChange={(e) => setBody((b) => { const c = [...b]; c[n - 1] = e.target.value; return c })} className={input} /></Field>)}
                {urlBtn && <Field label="Button opens" hint={`${urlBtn.url?.replace('{{1}}', '…')}`}><input value={button} onChange={(e) => setButton(e.target.value)} placeholder="e.g. products/270" className={input} /></Field>}
                {!data.marketingTemplates.length && <Notice tone="info">No Marketing template yet. They appear here once Meta approves them.</Notice>}
              </div>
              {/* phone-style preview */}
              <div className="mx-auto w-full max-w-[320px] rounded-[28px] bg-slate-900 p-2 shadow-xl">
                <div className="rounded-[22px] bg-[#efeae2] p-3">
                  <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-600"><span className="grid h-6 w-6 place-items-center rounded-full bg-orange-500 text-[10px] font-black text-white">H</span>Honic</p>
                  <div className="rounded-xl rounded-tl-sm bg-white p-2.5 text-[13px] leading-5 text-slate-800 shadow-sm">
                    {media === 'IMAGE' && (header ? <img src={header} alt="" className="mb-2 aspect-video w-full rounded-lg object-cover" /> : <div className="mb-2 grid aspect-video place-items-center rounded-lg bg-slate-100 text-xs text-slate-400">Picture</div>)}
                    {tpl ? <p className="whitespace-pre-line">{preview}</p> : <p className="text-slate-500">Choose a template to see it here.</p>}
                    {footer && <p className="mt-1.5 text-[11px] text-slate-400">{footer}</p>}
                    {urlBtn && <p className="mt-2 border-t border-slate-100 pt-2 text-center text-[13px] font-semibold text-sky-600">{urlBtn.text}</p>}
                  </div>
                </div>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
              <span className="flex items-center gap-2"><input value={testPhone} onChange={(e) => setTestPhone(e.target.value)} aria-label="Test phone" placeholder="Test phone 07…" className={`${input} w-40`} /><Btn busy={busy === 'test'} disabled={!tplName || !!busy} onClick={() => run('test')}>Send test</Btn></span>
              <Btn busy={busy === 'count'} disabled={!tplName || !!busy} onClick={() => run('count')}><Users className="h-4 w-4" /> Count</Btn>
              <Btn variant="primary" busy={busy === 'send'} disabled={!tplName || !!busy || !data.configured || !data.audience.offers} onClick={() => run('send')}><Send className="h-4 w-4" /> Send to {data.audience.offers}</Btn>
            </div>
            {progress && <div className="mt-3"><ProgressBar p={progress} /></div>}
            {msg && <div className="mt-3"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
          </Card>
          <CampaignHistory rows={data.campaigns || []} url="/api/whatsapp/campaign" onDone={reload} />
        </div>
      )}

      {tab === 'templates' && (
        <Card title="Message templates">
          <p className="text-sm text-slate-500">WhatsApp only lets the shop start a conversation with templates Meta approved. Order messages use the Utility ones automatically; offers use Marketing ones.</p>
          {data.templatesError && <p className="mt-2 text-sm text-amber-700">{data.templatesError}</p>}
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {data.allTemplates.map((t) => (
              <li key={t.name + t.language} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2.5 text-sm">
                <span className="min-w-0"><span className="block truncate font-semibold">{LABEL[t.name] || t.name}</span><span className="block truncate font-mono text-[11px] text-slate-500">{t.name} · {t.category.toLowerCase()} · {t.language}</span></span>
                <Badge tone={tone(t.status)}>{t.status.toLowerCase()}</Badge>
              </li>
            ))}
          </ul>
          {data.required.some((r) => r.status === 'MISSING') && <p className="mt-3 text-sm text-amber-700">Missing: {data.required.filter((r) => r.status === 'MISSING').map((r) => r.name).join(', ')}</p>}
        </Card>
      )}

      {tab === 'setup' && (
        <Card title={<span className="flex items-center gap-2"><Settings2 className="h-4 w-4" /> Set-up checklist</span>}>
          <ul className="mb-4 grid gap-2 text-sm sm:grid-cols-3">
            <li className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2">{data.configured ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <XCircle className="h-4 w-4 text-red-500" />}API keys</li>
            <li className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2">{data.webhook.verifyToken && data.webhook.appSecret ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <XCircle className="h-4 w-4 text-red-500" />}Webhook</li>
            <li className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2">{approved > 0 ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <XCircle className="h-4 w-4 text-red-500" />}Approved templates</li>
          </ul>
          <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700">
            <li>Meta Business → WhatsApp → API Setup: connect a phone number (prefer a <strong>second</strong> number, or use coexistence if you keep the WhatsApp Business app on +255 786 957 939).</li>
            <li>Create a system user + permanent token with <code className="rounded bg-slate-100 px-1">whatsapp_business_messaging</code> and <code className="rounded bg-slate-100 px-1">whatsapp_business_management</code>.</li>
            <li>Add the same six <code className="rounded bg-slate-100 px-1">WHATSAPP_*</code> values to <strong>both</strong> Vercel projects (shop + this admin) and local <code className="rounded bg-slate-100 px-1">.env.local</code>. Full list: <code className="rounded bg-slate-100 px-1">honicstore/docs/WHATSAPP_TEMPLATES.md</code>.</li>
            <li>Run Supabase SQL <code className="rounded bg-slate-100 px-1">honicstore/database/2026-11-27-whatsapp.sql</code> if tables are missing.</li>
            <li>
              Meta → Webhook — Callback URL:{' '}
              <span className="break-all font-mono text-xs text-orange-700">{(process.env.NEXT_PUBLIC_SITE_URL || 'https://honiccompanystore.com').replace(/\/$/, '')}/api/webhooks/whatsapp</span>
              {' '}· Verify token = your <code className="rounded bg-slate-100 px-1">WHATSAPP_VERIFY_TOKEN</code> · Subscribe to <strong>messages</strong>.
            </li>
            <li>Create the order templates in WhatsApp Manager (names in the Templates tab). Redeploy shop + admin, then hit Refresh here.</li>
          </ol>
          <p className="mt-3 text-xs text-slate-500">Shop CLI: <code className="rounded bg-slate-100 px-1">node scripts/check-whatsapp-setup.mjs</code> · <Link href="/offers" className="font-semibold text-orange-600 hover:underline"><Megaphone className="mr-1 inline h-3.5 w-3.5" />Price offers</Link></p>
        </Card>
      )}
    </>
  )
}
