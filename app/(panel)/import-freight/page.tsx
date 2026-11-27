"use client"

import { useEffect, useState } from 'react'
import { Plane, Plus, Ship, Trash2 } from 'lucide-react'
import { Btn, Card, Field, Notice, PageHeader, input, send, tsh, when, useAdmin } from '@/components/kit'
import { useIsOwner } from '@/components/role'
import { quoteFreight, type FreightSettings, type Tier } from '@/lib/import-freight'

/** Example parcels for the live preview (packed size of one piece). */
const EXAMPLES = [
  { name: 'Sensor / small module', weightKg: 0.1, lengthCm: 10, widthCm: 8, heightCm: 4, quantity: 1 },
  { name: 'Phone-size box', weightKg: 0.5, lengthCm: 20, widthCm: 15, heightCm: 10, quantity: 1 },
  { name: 'Shoe-box, 3 kg', weightKg: 3, lengthCm: 35, widthCm: 25, heightCm: 15, quantity: 1 },
  { name: 'Carton, 15 kg', weightKg: 15, lengthCm: 50, widthCm: 40, heightCm: 40, quantity: 1 },
  { name: 'Machine, 60 kg', weightKg: 60, lengthCm: 80, widthCm: 60, heightCm: 60, quantity: 1 },
]

export default function ImportFreightPage() {
  const isOwner = useIsOwner()
  const { data, error, reload } = useAdmin<{ settings: FreightSettings; updatedAt: string | null }>('/api/import-freight')
  const [s, setS] = useState<FreightSettings | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  useEffect(() => { if (data && !s) setS(data.settings) }, [data, s]) // eslint-disable-line react-hooks/set-state-in-effect -- start editing from the saved prices

  if (error) return <Notice tone="error">{error}</Notice>
  if (!s) return <div className="h-96 animate-pulse rounded-2xl bg-white" />

  const n = (v: string) => { const x = Number(v.replace(',', '.')); return Number.isFinite(x) ? x : 0 }
  const setAir = (patch: Partial<FreightSettings['air']>) => setS({ ...s, air: { ...s.air, ...patch } })
  const setSea = (patch: Partial<FreightSettings['sea']>) => setS({ ...s, sea: { ...s.sea, ...patch } })
  const save = async () => {
    setBusy(true); setMsg(null)
    try { await send('/api/import-freight', 'POST', s); setMsg({ tone: 'ok', text: 'Saved. The shop uses the new prices within a minute.' }); reload() } catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Could not save' }) } finally { setBusy(false) }
  }

  const tiers = (list: Tier[], unit: string, onChange: (t: Tier[]) => void) => (
    <div className="space-y-2">
      {list.map((t, i) => (
        <div key={i} className="flex items-center gap-2 text-sm">
          <span className="w-12 shrink-0 text-slate-500">{i === 0 ? 'From 0' : 'From'}</span>
          <input disabled={!isOwner || i === 0} inputMode="decimal" value={t.from} onChange={(e) => onChange(list.map((x, j) => (j === i ? { ...x, from: n(e.target.value) } : x)))} className={`${input} w-24 py-2 tabular-nums`} aria-label={`Break ${i + 1} starts at (${unit})`} />
          <span className="shrink-0 text-slate-500">{unit} → $</span>
          <input disabled={!isOwner} inputMode="decimal" value={t.usd} onChange={(e) => onChange(list.map((x, j) => (j === i ? { ...x, usd: n(e.target.value) } : x)))} className={`${input} w-24 py-2 tabular-nums`} aria-label={`Price per ${unit} for break ${i + 1}`} />
          <span className="shrink-0 text-slate-500">/{unit}</span>
          {isOwner && i > 0 && <button type="button" aria-label="Remove break" onClick={() => onChange(list.filter((_, j) => j !== i))} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>}
        </div>
      ))}
      {isOwner && list.length < 8 && <Btn small onClick={() => onChange([...list, { from: (list.at(-1)?.from || 0) + (unit === 'kg' ? 50 : 1), usd: list.at(-1)?.usd || 1 }])}><Plus className="h-3.5 w-3.5" /> Add a weight break</Btn>}
    </div>
  )

  return (
    <>
      <PageHeader title="China shipping prices" text={`Air and sea prices for Buy from China items. Shoppers see them on the China pages and pay them at checkout.${data?.updatedAt ? ` Last changed ${when(data.updatedAt)}.` : ''}`}>
        {isOwner && <Btn variant="primary" busy={busy} onClick={save}>Save prices</Btn>}
      </PageHeader>
      {!isOwner && <div className="mb-4"><Notice tone="info">Only an owner can change these prices.</Notice></div>}
      {msg && <div className="mb-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={<span className="flex items-center gap-2"><Plane className="h-4 w-4 text-orange-500" /> Air</span>}>
          <p className="mb-3 text-xs text-slate-500">Priced per chargeable kg: the larger of the real weight and the volume weight (L × W × H cm ÷ divisor). The whole shipment pays the rate of the break it falls into.</p>
          {tiers(s.air.tiers, 'kg', (t) => setAir({ tiers: t }))}
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Divisor" hint="6000 air cargo · 5000 courier"><input disabled={!isOwner} inputMode="numeric" value={s.air.divisor} onChange={(e) => setAir({ divisor: n(e.target.value) })} className={input} /></Field>
            <Field label="Minimum kg"><input disabled={!isOwner} inputMode="decimal" value={s.air.minKg} onChange={(e) => setAir({ minKg: n(e.target.value) })} className={input} /></Field>
            <Field label="Rounding kg"><input disabled={!isOwner} inputMode="decimal" value={s.air.stepKg} onChange={(e) => setAir({ stepKg: n(e.target.value) })} className={input} /></Field>
            <Field label="Days"><span className="flex items-center gap-1"><input disabled={!isOwner} inputMode="numeric" value={s.air.daysMin} onChange={(e) => setAir({ daysMin: n(e.target.value) })} className={`${input} px-2`} aria-label="Air days from" />–<input disabled={!isOwner} inputMode="numeric" value={s.air.daysMax} onChange={(e) => setAir({ daysMax: n(e.target.value) })} className={`${input} px-2`} aria-label="Air days to" /></span></Field>
          </div>
        </Card>
        <Card title={<span className="flex items-center gap-2"><Ship className="h-4 w-4 text-orange-500" /> Sea</span>}>
          <p className="mb-3 text-xs text-slate-500">Priced per CBM (L × W × H cm ÷ 1,000,000). The whole shipment pays the rate of the break it falls into.</p>
          {tiers(s.sea.tiers, 'CBM', (t) => setSea({ tiers: t }))}
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Field label="Minimum CBM" hint="e.g. 0.05 = 50 × 50 × 20 cm"><input disabled={!isOwner} inputMode="decimal" value={s.sea.minCbm} onChange={(e) => setSea({ minCbm: n(e.target.value) })} className={input} /></Field>
            <Field label="Days"><span className="flex items-center gap-1"><input disabled={!isOwner} inputMode="numeric" value={s.sea.daysMin} onChange={(e) => setSea({ daysMin: n(e.target.value) })} className={`${input} px-2`} aria-label="Sea days from" />–<input disabled={!isOwner} inputMode="numeric" value={s.sea.daysMax} onChange={(e) => setSea({ daysMax: n(e.target.value) })} className={`${input} px-2`} aria-label="Sea days to" /></span></Field>
          </div>
        </Card>
      </div>

      <Card title="Exchange rate" className="mt-5">
        <div className="flex flex-wrap items-end gap-4">
          <Field label="TSh per US$" hint="Prices are in US$ and charged in TSh at this rate, rounded up to the next TSh 100."><input disabled={!isOwner} inputMode="decimal" value={s.usdTzs} onChange={(e) => setS({ ...s, usdTzs: n(e.target.value) })} className={`${input} w-40 text-lg font-bold tabular-nums`} /></Field>
          <p className="text-sm text-slate-500">Keep this close to the bank rate you pay your forwarder with.</p>
        </div>
      </Card>

      <Card title="What shoppers pay (preview)" className="mt-5" pad={false}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead><tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-500"><th className="px-5 py-3">Parcel</th><th className="px-4 py-3">Size · weight</th><th className="px-4 py-3 text-right">Air</th><th className="px-5 py-3 text-right">Sea</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {EXAMPLES.map((x) => {
                const a = quoteFreight([x], 'air', s), b = quoteFreight([x], 'sea', s)
                return (
                  <tr key={x.name}>
                    <td className="px-5 py-3 font-semibold">{x.name}</td>
                    <td className="px-4 py-3 text-slate-500">{x.lengthCm}×{x.widthCm}×{x.heightCm} cm · {x.weightKg} kg</td>
                    <td className="px-4 py-3 text-right tabular-nums"><b>{tsh(a.tzs)}</b><span className="block text-xs text-slate-500">{a.chargeable} kg × ${a.rateUsd}</span></td>
                    <td className="px-5 py-3 text-right tabular-nums"><b>{tsh(b.tzs)}</b><span className="block text-xs text-slate-500">{b.chargeable} CBM × ${b.rateUsd}</span></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  )
}
