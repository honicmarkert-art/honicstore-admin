"use client"

/** Product costs (owners): what each product costs (buying price + transport), what it sells for and what it earned. */
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { PiggyBank, ShoppingBag, TriangleAlert, Truck, Wallet } from 'lucide-react'
import { Badge, Btn, Empty, Notice, PageHeader, Pager, Stat, card, input, send, tsh, useAdmin } from '@/components/kit'
import { CounterTabs } from '@/components/counter-tabs'
import { TransportDrawer } from '@/components/transport-drawer'
import type { CostRow } from '@/lib/shop-money'

const PAGE = 50
const COLS = 'xl:grid-cols-[minmax(0,1fr)_120px_90px_100px_100px_110px_120px]'

/** Saves when you leave the box or press Enter (Enter also moves to the next product). */
function BuyingPrice({ p, onSave }: { p: CostRow; onSave: (buying: number | null) => Promise<void> }) {
  const [text, setText] = useState<string | null>(null) // null = not being edited
  const value = text ?? (p.buying == null ? '' : String(Math.round(p.buying)))
  const commit = () => {
    if (text == null) return
    const n = text === '' ? null : Number(text)
    setText(null)
    if (n !== (p.buying == null ? null : Math.round(p.buying)) || (p.estimated && n != null)) onSave(n)
  }
  return (
    <input inputMode="numeric" data-buying value={value ? Number(value).toLocaleString('en-US') : value} placeholder="Add" aria-label={`Buying price of ${p.name}`}
      onChange={(e) => setText(e.target.value.replace(/\D/g, '').slice(0, 9))} onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setText(null)
        if (e.key !== 'Enter') return
        const all = [...document.querySelectorAll<HTMLInputElement>('[data-buying]')]
        const next = all[all.indexOf(e.currentTarget) + 1]
        if (next) { next.focus(); next.select() } else e.currentTarget.blur()
      }}
      className={`${input} !px-2.5 !py-1.5 text-right font-semibold tabular-nums ${p.buying == null ? 'border-orange-300 bg-orange-50' : ''}`} />
  )
}

export default function CostsPage() {
  const { data, error, loading, reload, setData } = useAdmin<{ products: CostRow[] }>('/api/shop-money/costs')
  const [group, setGroup] = useState('diy')
  const [q, setQ] = useState('')
  const [missing, setMissing] = useState(false)
  const [kept, setKept] = useState<Set<number>>(new Set()) // just priced: stay in the "no buying price" list until it is opened again
  const [page, setPage] = useState(1)
  const [chosen, setChosen] = useState<Set<number>>(new Set())
  const [open, setOpen] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  const all = useMemo(() => data?.products || [], [data])
  const groups = useMemo(() => [...new Set(all.filter((p) => p.diy).map((p) => p.category))].sort(), [all])
  const inGroup = useMemo(() => all.filter((p) => (group === 'all' ? true : group === 'diy' ? p.diy : p.diy && p.category === group)), [all, group])
  const term = q.trim().toLowerCase()
  const list = inGroup.filter((p) => (!missing || p.buying == null || kept.has(p.id)) && (!term || `${p.name} ${p.sku || ''}`.toLowerCase().includes(term)))
  const shown = list.slice((page - 1) * PAGE, page * PAGE)
  const noPrice = inGroup.filter((p) => p.buying == null).length
  const known = inGroup.filter((p) => p.profit != null)
  const sum = (rows: CostRow[], f: 'sales' | 'profit' | 'sold') => rows.reduce((n, p) => n + (p[f] || 0), 0)
  const unpricedSales = sum(inGroup, 'sales') - sum(known, 'sales')
  const picked = all.filter((p) => chosen.has(p.id))
  const filter = (f: () => void) => { f(); setPage(1); setKept(new Set()) }
  const toggle = (ids: number[], on: boolean) => setChosen((c) => { const n = new Set(c); for (const id of ids) if (on) n.add(id); else n.delete(id); return n })

  const save = async (p: CostRow, buying: number | null) => {
    const put = (patch: Partial<CostRow>) => setData((d) => d && { products: d.products.map((x) => (x.id === p.id ? { ...x, ...patch } : x)) })
    setMsg(null); setKept((k) => new Set(k).add(p.id))
    // sold pieces without a known cost take this price: worked out again on the next load
    put({ buying, estimated: false })
    try { await send('/api/shop-money/costs', 'PATCH', { product_id: p.id, buying }) }
    catch (e) { put({ buying: p.buying, estimated: p.estimated }); setMsg({ tone: 'error', text: `${p.name}: ${e instanceof Error ? e.message : 'not saved'}` }) }
  }
  const cell = (label: string, value: React.ReactNode) => <span className="text-sm tabular-nums xl:text-right"><span className="block text-[11px] text-slate-500 xl:hidden">{label}</span>{value}</span>

  return (
    <>
      <PageHeader title="Product costs" text="What each product costs you, what you sell it for, and what it earned." />
      <CounterTabs />
      {error && <Notice tone="error">{error}</Notice>}
      {loading && !data ? <div className="h-96 animate-pulse rounded-2xl bg-white" /> : !data ? null : (
        <div className="space-y-4 pb-20">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Sold" icon={<ShoppingBag className="h-5 w-5" />} value={tsh(sum(inGroup, 'sales'))} hint={`${sum(inGroup, 'sold').toLocaleString('en-US')} pieces in 12 months`} />
            <Stat label="Cost of those" icon={<Wallet className="h-5 w-5" />} value={tsh(sum(known, 'sales') - sum(known, 'profit'))} hint="Buying price + transport" />
            <Stat label="Profit" icon={<PiggyBank className="h-5 w-5" />} tone={sum(known, 'profit') < 0 ? 'red' : 'emerald'} value={tsh(sum(known, 'profit'))} hint={unpricedSales > 0 ? `Leaves out ${tsh(unpricedSales)} sold with no buying price` : 'Before rent, salaries and other expenses'} />
            <Stat label="No buying price" icon={<TriangleAlert className="h-5 w-5" />} tone={noPrice ? 'orange' : 'emerald'} value={noPrice} hint={`of ${inGroup.length} products`} />
          </div>
          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
          <div className="flex flex-wrap items-center gap-2">
            <input value={q} onChange={(e) => filter(() => setQ(e.target.value))} placeholder="Search name or code" aria-label="Search product" className={`${input} sm:!w-64`} />
            <select value={group} onChange={(e) => filter(() => setGroup(e.target.value))} aria-label="Products" className={`${input} !w-auto max-w-full font-semibold`}>
              <option value="diy">All DIY components</option>
              {groups.map((g) => <option key={g} value={g}>{g}</option>)}
              <option value="all">All products</option>
            </select>
            <label className="flex items-center gap-2 px-1 py-2 text-sm"><input type="checkbox" checked={missing} onChange={(e) => filter(() => setMissing(e.target.checked))} className="h-4 w-4 accent-orange-500" />No buying price only</label>
          </div>
          <section className={card}>
            <div className={`flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-xs font-semibold text-slate-500 xl:grid ${COLS}`}>
              <label className="flex items-center gap-3"><input type="checkbox" className="h-4 w-4 accent-orange-500" checked={!!list.length && list.every((p) => chosen.has(p.id))} onChange={(e) => toggle(list.map((p) => p.id), e.target.checked)} />Choose all {list.length}</label>
              {['Buying price', 'Transport', 'Total cost', 'Sells for', 'Profit each', 'Sold, 12 months'].map((h) => <span key={h} className="hidden text-right xl:block">{h}</span>)}
            </div>
            {!shown.length ? <Empty>No product found.</Empty> : (
              <ul className="divide-y divide-slate-100">
                {shown.map((p) => {
                  const cost = p.buying == null ? null : p.buying + p.transport
                  const each = cost == null ? null : p.price - cost
                  return (
                    <li key={p.id} className={`grid grid-cols-3 items-center gap-3 px-4 py-3 ${COLS}`}>
                      <span className="col-span-3 flex min-w-0 items-center gap-3 xl:col-span-1">
                        <input type="checkbox" checked={chosen.has(p.id)} onChange={(e) => toggle([p.id], e.target.checked)} aria-label={`Choose ${p.name}`} className="h-4 w-4 shrink-0 accent-orange-500" />
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {p.image ? <img src={p.image} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded-lg bg-slate-50 object-contain" /> : <span className="h-10 w-10 shrink-0 rounded-lg bg-slate-100" />}
                        <span className="min-w-0 text-sm"><Link href={`/products/${p.id}`} className="line-clamp-2 font-medium hover:text-orange-600">{p.name}</Link>
                          {p.china && <Badge>From China</Badge>}</span>
                      </span>
                      {cell('Buying price', <><BuyingPrice p={p} onSave={(n) => save(p, n)} />{p.estimated && <span className="block text-[11px] text-orange-700">Estimate, check it</span>}</>)}
                      {cell('Transport', p.transport ? tsh(p.transport) : '—')}
                      {cell('Total cost', cost == null ? '—' : tsh(cost))}
                      {cell('Sells for', tsh(p.price))}
                      {cell('Profit each', each == null ? '—' : <b className={each < 0 ? 'text-red-600' : 'text-emerald-700'}>{tsh(each)}{p.price > 0 && <span className="block text-xs font-normal">{Math.round((each / p.price) * 100)}%</span>}</b>)}
                      {cell('Sold, 12 months', p.sold ? <>{p.sold}<span className="block text-xs text-slate-500">{tsh(p.sales)}</span></> : '—')}
                    </li>
                  )
                })}
              </ul>
            )}
            <Pager page={page} total={list.length} pageSize={PAGE} onPage={setPage} />
          </section>
        </div>
      )}
      {!!picked.length && (
        <div className="fixed inset-x-3 bottom-3 z-20 mx-auto flex max-w-xl items-center gap-3 rounded-2xl bg-slate-900 px-4 py-3 text-white shadow-lg">
          <span className="text-sm font-semibold">{picked.length} chosen</span>
          <button type="button" onClick={() => setChosen(new Set())} className="text-sm text-slate-300 hover:text-white">Clear</button>
          <Btn variant="primary" className="ml-auto" onClick={() => setOpen(true)}><Truck className="h-4 w-4" /> Add transport</Btn>
        </div>
      )}
      {open && !!picked.length && (
        <TransportDrawer products={picked} onClose={() => setOpen(false)} onRemove={(id) => toggle([id], false)}
          onSaved={(text) => { setOpen(false); setChosen(new Set()); setMsg({ tone: 'ok', text }); reload() }} />
      )}
    </>
  )
}
