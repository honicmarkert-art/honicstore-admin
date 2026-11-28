"use client"

/**
 * WhatsApp inbox: every conversation with customers on the shop's WhatsApp number.
 * Incoming messages arrive through the shop's webhook; replies go out from here (free text only within
 * 24 h of the customer's last message, a WhatsApp rule). Order updates the shop sent appear in the chat.
 */
import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft, Clock, FileText, MessageCircle, Package, RefreshCw, Search, Send } from 'lucide-react'
import { Badge, Btn, Card, Empty, PageHeader, input, send, tsh, ago, when, useAdmin } from '@/components/kit'

type Conversation = { phone: string; name: string | null; last_message: string | null; last_message_at: string | null; unread: number; last_inbound_at: string | null }
type Message = {
  id: string; direction: 'in' | 'out'; kind: string; template: string | null; body: string | null
  media_type: string | null; media_id: string | null; media_mime: string | null; media_name: string | null
  status: string | null; sent_by: string | null; created_at: string
}
type Thread = {
  phone: string; windowOpen: boolean; windowEndsAt: string | null; enabled: boolean
  contact: { name: string | null; updates_opt_in: boolean; marketing_opt_in: boolean; opted_out_at: string | null } | null
  messages: Message[]
  orders: { id: string; order_number: string; status: string; payment_status: string; total_amount: number; created_at: string }[]
}

const TEMPLATE_LABEL: Record<string, string> = {
  honic_order_paid: 'Payment received + invoice', honic_order_shipped: 'Order shipped', honic_order_ready: 'Ready for pickup',
  honic_order_delivered: 'Order delivered', honic_order_expired: 'Unpaid order cancelled', honic_offer_price: 'Offer answer',
  honic_import_shipping_price: 'China shipping price', honic_weekly_offer: 'Offer campaign',
}
const fmtPhone = (p: string) => `+${p.slice(0, 3)} ${p.slice(3, 6)} ${p.slice(6, 9)} ${p.slice(9)}`.trim()
const visible = () => typeof document === 'undefined' || document.visibilityState === 'visible'

function usePoll(fn: () => void, ms: number) {
  const ref = useRef(fn)
  useEffect(() => { ref.current = fn })
  useEffect(() => {
    const t = setInterval(() => { if (visible()) ref.current() }, ms)
    return () => clearInterval(t)
  }, [ms])
}

function Bubble({ m }: { m: Message }) {
  const mine = m.direction === 'out'
  const media = m.media_id ? `/api/inbox/media/${m.media_id}` : null
  return (
    <li className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm shadow-sm sm:max-w-[70%] ${mine ? 'rounded-br-md bg-emerald-600 text-white' : 'rounded-bl-md bg-white text-slate-800 ring-1 ring-slate-200'}`}>
        {m.template && <p className={`mb-1 text-[11px] font-bold uppercase tracking-wide ${mine ? 'text-emerald-100' : 'text-slate-500'}`}>{TEMPLATE_LABEL[m.template] || m.template.replace(/^honic_/, '').replace(/_/g, ' ')} · automatic</p>}
        {media && (m.media_type === 'image' || m.media_type === 'sticker') && (
          // eslint-disable-next-line @next/next/no-img-element
          <a href={media} target="_blank" rel="noopener noreferrer"><img src={media} alt={m.body || 'Photo from the customer'} loading="lazy" className="mb-1 max-h-72 w-full rounded-xl bg-slate-100 object-contain" /></a>
        )}
        {media && m.media_type === 'audio' && <audio controls preload="none" src={media} className="mb-1 w-64 max-w-full" />}
        {media && m.media_type === 'video' && <video controls preload="none" src={media} className="mb-1 max-h-72 w-full rounded-xl" />}
        {media && m.media_type === 'document' && (
          <a href={`${media}?download=1`} className="mb-1 flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100">
            <FileText className="h-4 w-4 shrink-0" /><span className="truncate">{m.media_name || 'Document'}</span>
          </a>
        )}
        {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
        <p className={`mt-1 text-right text-[10px] ${mine ? 'text-emerald-100' : 'text-slate-400'}`}>
          {when(m.created_at)}{mine && m.status ? ` · ${m.status}` : ''}{mine && m.sent_by ? ' · by team' : ''}
        </p>
      </div>
    </li>
  )
}

function Chat({ phone, onBack, onRead }: { phone: string; onBack: () => void; onRead: () => void }) {
  const { data, error, reload, loading } = useAdmin<Thread>(`/api/inbox/${phone}`)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const count = data?.messages.length || 0
  usePoll(reload, 8000)
  useEffect(() => { onRead() }, [data, onRead])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [count, phone])

  const reply = async () => {
    if (!text.trim()) return
    setBusy(true); setSendError(null)
    try { await send(`/api/inbox/${phone}`, 'POST', { text }); setText(''); await reload() } catch (e) { setSendError(e instanceof Error ? e.message : 'Not sent') } finally { setBusy(false) }
  }
  const name = data?.contact?.name

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
        <button type="button" onClick={onBack} className="-ml-1 rounded-lg p-1.5 hover:bg-slate-100 lg:hidden" aria-label="Back to conversations"><ArrowLeft className="h-5 w-5" /></button>
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold text-slate-900">{name || fmtPhone(phone)}</p>
          <p className="truncate text-xs text-slate-500">{name ? fmtPhone(phone) : 'Customer'}{data?.contact?.opted_out_at ? ' · opted out of offers' : ''}</p>
        </div>
        <a href={`https://wa.me/${phone}`} target="_blank" rel="noopener noreferrer" className="hidden text-xs font-semibold text-emerald-700 hover:underline sm:inline">wa.me link</a>
      </div>

      {!!data?.orders.length && (
        <div className="flex gap-2 overflow-x-auto border-b border-slate-100 bg-slate-50 px-4 py-2 [scrollbar-width:none]">
          {data.orders.map((o) => (
            <Link key={o.id} href={`/orders/${o.id}`} className="flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 hover:text-orange-600">
              <Package className="h-3.5 w-3.5" />{o.order_number} · {tsh(o.total_amount)} · {o.status}
            </Link>
          ))}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto bg-[#efeae2] px-3 py-4 sm:px-5">
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        {loading && !data ? <div className="mx-auto h-24 max-w-sm animate-pulse rounded-2xl bg-white/70" />
          : !count ? <p className="py-10 text-center text-sm text-slate-500">No messages yet.</p>
            : <ul className="space-y-2">{data!.messages.map((m) => <Bubble key={m.id} m={m} />)}</ul>}
        <div ref={end} />
      </div>

      <div className="border-t border-slate-200 bg-white p-3">
        {data && !data.windowOpen ? (
          <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-amber-200">
            <Clock className="mt-0.5 h-4 w-4 shrink-0" />
            The 24-hour reply window is closed{data.windowEndsAt ? ` (ended ${ago(data.windowEndsAt)})` : ''}. WhatsApp only allows a free reply within 24 hours of the customer&apos;s last message. Order updates are still sent automatically.
          </p>
        ) : (
          <>
            {data?.windowEndsAt && <p className="mb-2 text-xs text-slate-500">You can reply until {when(data.windowEndsAt)}.</p>}
            <div className="flex items-end gap-2">
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={4000} placeholder="Write a reply…" aria-label="Reply"
                onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); reply() } }}
                className={`${input} min-h-[44px] resize-y`} />
              <Btn variant="primary" busy={busy} disabled={!text.trim() || !data?.enabled} onClick={reply} aria-label="Send reply"><Send className="h-4 w-4" /><span className="hidden sm:inline">Send</span></Btn>
            </div>
            <p className="mt-1 hidden text-[11px] text-slate-400 sm:block">Ctrl + Enter to send</p>
          </>
        )}
        {sendError && <p role="alert" className="mt-2 text-sm text-red-600">{sendError}</p>}
      </div>
    </div>
  )
}

function Inbox() {
  const router = useRouter()
  const sp = useSearchParams()
  const open = sp.get('phone')
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  useEffect(() => { const t = setTimeout(() => setQuery(q.trim()), 300); return () => clearTimeout(t) }, [q])
  const { data, loading, error, reload, setData } = useAdmin<{ conversations: Conversation[] }>(`/api/inbox${query ? `?q=${encodeURIComponent(query)}` : ''}`)
  usePoll(reload, 15000)
  const select = (phone: string | null) => router.replace(phone ? `/inbox?phone=${phone}` : '/inbox', { scroll: false })
  const markRead = useCallback(() => {
    if (!open) return
    setData((d) => d && d.conversations.some((c) => c.phone === open && c.unread) ? { conversations: d.conversations.map((c) => (c.phone === open ? { ...c, unread: 0 } : c)) } : d)
  }, [open, setData])

  return (
    <>
      <PageHeader title="WhatsApp inbox" text="Messages customers send to the shop's WhatsApp number. Reply within 24 hours of their last message.">
        <Btn onClick={reload}><RefreshCw className="h-4 w-4" /> Refresh</Btn>
      </PageHeader>
      <Card pad={false} className="overflow-hidden">
        <div className="grid h-[calc(100dvh-13rem)] min-h-[420px] lg:grid-cols-[320px_1fr]">
          <aside className={`${open ? 'hidden lg:flex' : 'flex'} min-h-0 flex-col border-slate-200 lg:border-r`}>
            <div className="border-b border-slate-200 p-3">
              <label className="relative block">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or phone" aria-label="Search conversations" className={`${input} pl-9`} />
              </label>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {error && <p role="alert" className="p-4 text-sm text-red-600">{error}</p>}
              {loading && !data ? <div className="m-3 h-32 animate-pulse rounded-xl bg-slate-100" />
                : !data?.conversations.length ? <Empty>{query ? 'No conversation matches.' : 'No WhatsApp messages yet.'}</Empty>
                  : (
                    <ul>
                      {data.conversations.map((c) => (
                        <li key={c.phone}>
                          <button type="button" onClick={() => select(c.phone)} aria-current={open === c.phone ? 'true' : undefined}
                            className={`flex w-full items-start gap-3 border-b border-slate-100 px-4 py-3 text-left hover:bg-slate-50 ${open === c.phone ? 'bg-orange-50/60' : ''}`}>
                            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-100 text-sm font-bold text-emerald-800">{(c.name || '#').slice(0, 1).toUpperCase()}</span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center justify-between gap-2">
                                <span className={`truncate text-sm ${c.unread ? 'font-black text-slate-900' : 'font-semibold text-slate-800'}`}>{c.name || fmtPhone(c.phone)}</span>
                                <span className="shrink-0 text-[11px] text-slate-400">{ago(c.last_message_at)}</span>
                              </span>
                              <span className="mt-0.5 flex items-center justify-between gap-2">
                                <span className={`truncate text-xs ${c.unread ? 'text-slate-800' : 'text-slate-500'}`}>{c.last_message || '—'}</span>
                                {c.unread > 0 && <Badge tone="green">{c.unread}</Badge>}
                              </span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
            </div>
          </aside>
          <section className={`${open ? 'flex' : 'hidden lg:flex'} min-h-0 flex-col`}>
            {open ? <Chat key={open} phone={open} onBack={() => select(null)} onRead={markRead} />
              : <div className="grid flex-1 place-items-center p-6 text-center text-sm text-slate-500"><span><MessageCircle className="mx-auto mb-2 h-8 w-8 text-slate-300" />Choose a conversation.</span></div>}
          </section>
        </div>
      </Card>
    </>
  )
}

export default function InboxPage() {
  return <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-white" />}><Inbox /></Suspense>
}
