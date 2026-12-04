"use client"

/** Stock (owners): value of the shelf stock, low and out-of-stock products, corrections and the stock history. */
import { useState } from 'react'
import Link from 'next/link'
import { Boxes, Minus, PackageX, Plus, Tag, TriangleAlert } from 'lucide-react'
import { Badge, Btn, Card, Empty, Notice, PageHeader, Stat, input, send, tsh, when, useAdmin } from '@/components/kit'
import { CounterTabs } from '@/components/counter-tabs'

type Res = {
  products: number; units: number; stockValue: number; saleValue: number; profit: number; missingCost: number; estimated: number; outOfStock: number; lowCount: number
  lowStock: { id: number; name: string; stock: number; options: boolean }[]
  movements: { id: number; product_id: number; variant_id: number | null; change: number; stock_after: number | null; reason: string; ref: string | null; note: string | null; created_at: string; name: string }[]
}
const REASON: Record<string, { label: string; tone: 'green' | 'orange' | 'slate' | 'blue' }> = {
  purchase: { label: 'Bought', tone: 'green' }, adjustment: { label: 'Corrected', tone: 'orange' }, return: { label: 'Returned', tone: 'blue' }, change: { label: 'Online order / edit', tone: 'slate' }, sale: { label: 'Shop sale', tone: 'green' },
}

function Adjust({ id, onDone }: { id: number; onDone: () => void }) {
  const [n, setN] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const go = async (sign: 1 | -1) => {
    const change = sign * (Number(n) || 0)
    if (!change) { setErr('How many?'); return }
    setBusy(true); setErr(null)
    try { await send('/api/shop-money/stock', 'POST', { product_id: id, change, reason: 'adjustment', note: note || 'Counted' }); setN(''); setNote(''); onDone() } catch (e) { setErr(e instanceof Error ? e.message : 'Failed') } finally { setBusy(false) }
  }
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <input inputMode="numeric" value={n} onChange={(e) => setN(e.target.value.replace(/\D/g, ''))} placeholder="Qty" aria-label="Pieces" className={`${input} w-16 py-1.5`} />
      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why (counted, damaged…)" aria-label="Reason" maxLength={300} className={`${input} w-44 py-1.5`} />
      <Btn small busy={busy} onClick={() => go(1)} aria-label="Add pieces"><Plus className="h-3.5 w-3.5" /></Btn>
      <Btn small busy={busy} onClick={() => go(-1)} aria-label="Remove pieces"><Minus className="h-3.5 w-3.5" /></Btn>
      {err && <span className="text-xs text-red-600">{err}</span>}
    </span>
  )
}

export default function StockPage() {
  const { data, error, loading, reload } = useAdmin<Res>('/api/shop-money/stock')
  return (
    <>
      <PageHeader title="Stock" text="DIY components on your shelf. Items ordered from China are not counted.">
        <Link href="/shop-money/expenses?buy=new"><Btn variant="primary"><Plus className="h-4 w-4" /> Add stock</Btn></Link>
      </PageHeader>
      <CounterTabs />
      {error && <Notice tone="error">{error}</Notice>}
      {loading && !data ? <div className="h-96 animate-pulse rounded-2xl bg-white" /> : !data ? null : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Stock value (what it cost)" icon={<Boxes className="h-5 w-5" />} value={tsh(data.stockValue)} hint={`${data.units.toLocaleString('en-US')} pieces · ${data.products} products`} />
            <Stat label="Stock value (shop price)" icon={<Tag className="h-5 w-5" />} value={tsh(data.saleValue)} hint={data.missingCost < data.products ? `${tsh(data.profit)} profit if all sold${data.missingCost ? `, from the ${data.products - data.missingCost} with a buying price` : ''}` : undefined} />
            <Stat label="Out of stock" tone={data.outOfStock ? 'orange' : 'slate'} icon={<PackageX className="h-5 w-5" />} value={data.outOfStock} hint={`${data.lowCount} low (5 or fewer)`} />
            <Stat label="No buying price" tone={data.missingCost ? 'orange' : 'emerald'} icon={<TriangleAlert className="h-5 w-5" />} value={data.missingCost} hint={data.estimated ? `${data.estimated} more are estimates to check` : 'Add them in Product costs'} />
          </div>
          {data.missingCost > 0 && <Notice tone="info">“What it cost” only counts the products that have a buying price. Fill in the others in <Link href="/shop-money/costs" className="font-semibold underline">Product costs</Link>.</Notice>}

          <Card title={data.lowCount > data.lowStock.length ? `Low stock (lowest ${data.lowStock.length} of ${data.lowCount})` : "Low stock"} pad={false}>
            {!data.lowStock.length ? <Empty>Nothing is running low.</Empty> : (
              <ul className="divide-y divide-slate-100">
                {data.lowStock.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5">
                    <Link href={`/products/${p.id}`} className="min-w-0 flex-1 truncate text-sm font-medium hover:text-orange-600">{p.name}</Link>
                    <Badge tone={p.stock <= 2 ? 'red' : 'orange'}>{p.stock} left</Badge>
                    <Link href={`/shop-money/expenses?buy=${p.id}`} className="text-xs font-semibold text-orange-600 hover:underline">Add stock</Link>
                    {p.options ? <Link href={`/products/${p.id}`} className="text-xs font-semibold text-orange-600 hover:underline">Change it in its options</Link> : <Adjust id={p.id} onDone={reload} />}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Stock history (all products)" pad={false}>
            {!data.movements.length ? <Empty>No stock changes recorded yet. Changes are recorded from today.</Empty> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-2">When</th><th className="px-3 py-2">Product</th><th className="px-3 py-2">Why</th><th className="px-3 py-2 text-right">Change</th><th className="px-5 py-2 text-right">Stock after</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.movements.map((m) => (
                      <tr key={m.id}>
                        <td className="whitespace-nowrap px-5 py-2 text-slate-500">{when(m.created_at)}</td>
                        <td className="max-w-[16rem] truncate px-3 py-2"><Link href={`/reports?product=${m.product_id}`} className="hover:text-orange-600">{m.name}</Link>{m.note && <span className="block truncate text-xs text-slate-400">{m.note}</span>}</td>
                        <td className="px-3 py-2"><Badge tone={(REASON[m.reason] || REASON.change).tone}>{(REASON[m.reason] || REASON.change).label}</Badge></td>
                        <td className={`px-3 py-2 text-right font-semibold tabular-nums ${m.change > 0 ? 'text-emerald-700' : 'text-red-600'}`}>{m.change > 0 ? `+${m.change}` : m.change}</td>
                        <td className="px-5 py-2 text-right tabular-nums">{m.stock_after ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </>
  )
}
