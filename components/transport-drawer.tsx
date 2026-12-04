"use client"

/** One transport payment, shared over the chosen products (one, a few or a whole shipment). */
import { useRef, useState } from 'react'
import { X } from 'lucide-react'
import { Btn, Drawer, Field, Notice, input, send, tsh } from '@/components/kit'
import { splitTransport, type SplitBy } from '@/lib/transport-split'
import { tzDay } from '@/lib/shop-counter'
import type { CostRow } from '@/lib/shop-money'

const VIA = { cash: 'Cash', mobile_money: 'Mobile money', bank: 'Bank', card: 'Card', other: 'Other' }
const digits = (s: string, max: number) => Number(s.replace(/\D/g, '').slice(0, max))

export function TransportDrawer({ products, onClose, onRemove, onSaved }: { products: CostRow[]; onClose: () => void; onRemove: (id: number) => void; onSaved: (text: string) => void }) {
  const priced = products.every((p) => p.buying)
  const [amount, setAmount] = useState(0)
  const [day, setDay] = useState(tzDay())
  const [via, setVia] = useState('mobile_money')
  const [supplier, setSupplier] = useState('')
  const [same, setSame] = useState(false)
  const [by, setBy] = useState<SplitBy>('value')
  const [qty, setQty] = useState<Record<number, number>>({})
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState<string | null>(null)
  const [id] = useState(() => crypto.randomUUID())
  const form = useRef<HTMLFormElement>(null)
  const split = priced ? by : 'pieces'
  const shares = splitTransport(amount, products.map((p) => ({ quantity: qty[p.id] || 0, buying: p.buying })), split)
  const ready = amount > 0 && products.length > 0 && products.every((p) => qty[p.id] > 0)

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setFail(null)
    try {
      await send('/api/shop-money/costs/transport', 'POST', { id, spent_on: day, amount, paid_via: via, supplier, same_delivery: same, split, items: products.map((p) => ({ product_id: p.id, quantity: qty[p.id] })) })
      onSaved(`${tsh(amount)} transport saved on ${products.length} product${products.length === 1 ? '' : 's'}.`)
    } catch (err) { setFail(err instanceof Error ? err.message : 'Could not save'); setBusy(false) }
  }

  return (
    <Drawer open onClose={() => { if (!busy) onClose() }} title="Transport to the shop"
      footer={<Btn variant="primary" busy={busy} disabled={!ready} onClick={() => form.current?.requestSubmit()}>Save transport</Btn>}>
      <form ref={form} onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount paid (TSh)"><input autoFocus inputMode="numeric" required value={amount ? amount.toLocaleString('en-US') : ''} onChange={(e) => setAmount(digits(e.target.value, 10))} className={`${input} font-bold tabular-nums`} /></Field>
          <Field label="Date paid"><input type="date" required max={tzDay()} value={day} onChange={(e) => setDay(e.target.value)} className={input} /></Field>
          <Field label="Paid with"><select value={via} onChange={(e) => setVia(e.target.value)} className={input}>{Object.entries(VIA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="Paid to"><input value={supplier} onChange={(e) => setSupplier(e.target.value)} maxLength={120} placeholder="Optional" className={input} /></Field>
        </div>
        {products.length > 1 && (
          <Field label="Share it by" hint={priced ? undefined : 'Sharing by buying price needs a buying price on every product here.'}>
            <select value={split} disabled={!priced} onChange={(e) => setBy(e.target.value as SplitBy)} className={input}>
              <option value="value">Buying price (dearer products carry more)</option><option value="pieces">Pieces (same for every piece)</option>
            </select>
          </Field>
        )}
        <label className="flex items-start gap-2.5 text-sm"><input type="checkbox" checked={same} onChange={(e) => setSame(e.target.checked)} className="mt-0.5 h-4 w-4 accent-orange-500" />
          <span>Second payment for the same delivery<span className="block text-xs text-slate-500">Tick it to add this to the transport already there. Otherwise it replaces it.</span></span></label>
        <div>
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-2"><span className="text-xs font-semibold text-slate-700">Pieces that came</span>
            <button type="button" onClick={() => setQty(Object.fromEntries(products.map((p) => [p.id, p.stock])))} className="text-xs font-semibold text-orange-600 hover:underline">Use stock count</button></div>
          <ul className="divide-y divide-slate-100">
            {products.map((p, i) => (
              <li key={p.id} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1 text-sm"><span className="line-clamp-2">{p.name}</span>
                  {shares[i] > 0 && qty[p.id] > 0 && <span className="text-xs text-slate-500">{tsh(shares[i])} · {tsh(shares[i] / qty[p.id])} each</span>}</span>
                <input inputMode="numeric" value={qty[p.id] || ''} onChange={(e) => setQty((q) => ({ ...q, [p.id]: digits(e.target.value, 6) }))} aria-label={`Pieces of ${p.name}`} placeholder="0" className={`${input} !w-20 text-right tabular-nums`} />
                <button type="button" onClick={() => onRemove(p.id)} aria-label={`Remove ${p.name}`} className="rounded-lg p-1.5 text-slate-400 hover:text-red-600"><X className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        </div>
        {fail && <Notice tone="error">{fail}</Notice>}
      </form>
    </Drawer>
  )
}
