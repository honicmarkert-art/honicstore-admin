"use client"

import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Download } from 'lucide-react'
import { ActivityReport } from '@/components/activity-report'
import { Btn, Card, Field, Notice, PageHeader, Pager, Stat, Table, td, tsh, input, useAdmin } from '@/components/kit'

type Month = { month: string; sales: number; orders: number; refunds: number; net: number; commission: number; payouts: number; invoiced: number; received: number }

const monthName = (k: string) => new Date(`${k}-15T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })
const EXPORTS = [
  { type: 'orders', label: 'Orders', text: 'Every order: customer, phone, TIN, total, payment, status and refund.' },
  { type: 'documents', label: 'Documents', text: 'Invoices, quotations, delivery notes and reports with paid and owed amounts.' },
  { type: 'payouts', label: 'Seller payouts', text: 'Money sent to sellers, with method and transaction ID.' },
] as const

export default function ReportsPage() {
  const product = useSearchParams().get('product')
  const [tab, setTab] = useState<'log' | 'months'>('log')
  return (
    <>
      <PageHeader title="Reports" text="What you bought, sold and spent, in Tanzania time. Owners only; every download is logged." />
      <div className="mb-5 flex gap-6 border-b border-slate-200">
        {([['log', 'Buying and selling'], ['months', 'Monthly totals']] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setTab(id)} aria-pressed={tab === id} className={`-mb-px border-b-2 pb-2.5 text-sm font-semibold transition ${tab === id ? 'border-orange-500 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-900'}`}>{label}</button>
        ))}
      </div>
      {tab === 'log' ? <ActivityReport key={product} product={product} /> : <MonthlyTotals />}
    </>
  )
}

function MonthlyTotals() {
  const [months, setMonths] = useState(12)
  const { data, error, loading } = useAdmin<{ months: Month[] }>(`/api/reports?months=${months}`)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)
  const rows = data?.months || []
  const shown = [...rows].reverse().slice((page - 1) * 12, page * 12)
  const sum = (f: keyof Omit<Month, 'month'>) => rows.reduce((s, r) => s + r[f], 0)
  const range = `${from ? `&from=${from}` : ''}${to ? `&to=${to}` : ''}`
  const max = Math.max(1, ...rows.map((r) => r.sales))

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <select aria-label="Period" className={`${input} !w-auto py-2`} value={months} onChange={(e) => { setMonths(Number(e.target.value)); setPage(1) }}>
          <option value={6}>Last 6 months</option><option value={12}>Last 12 months</option><option value={24}>Last 24 months</option>
        </select>
        <a href={`/api/export?type=monthly&months=${months}`}><Btn><Download className="h-4 w-4" /> Download</Btn></a>
      </div>
      {error && <div className="mb-4"><Notice tone="error">{error}</Notice></div>}

      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Shop sales" value={data ? tsh(sum('sales')) : '…'} hint={data ? `${sum('orders')} paid sales · ${tsh(sum('refunds'))} refunded` : ''} tone="emerald" />
        <Stat label="Commission earned" value={data ? tsh(sum('commission')) : '…'} hint="from sellers' completed sales" tone="sky" />
        <Stat label="Payouts sent" value={data ? tsh(sum('payouts')) : '…'} hint="to sellers" tone="orange" />
        <Stat label="Invoice payments" value={data ? tsh(sum('received')) : '…'} hint={data ? `of ${tsh(sum('invoiced'))} invoiced` : ''} />
      </div>

      <Card title="Month by month" pad={false}>
        {/* phones and tablets: one card per month */}
        <ul className="divide-y divide-slate-100 xl:hidden">
          {shown.map((r) => (
            <li key={r.month} className="px-4 py-3 text-sm">
              <p className="font-bold">{monthName(r.month)}</p>
              <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 text-xs md:grid-cols-4 md:gap-x-6">
                <dt className="text-slate-500">Shop sales</dt><dd className="text-right tabular-nums">{tsh(r.sales)} · {r.orders}</dd>
                <dt className="text-slate-500">Refunds</dt><dd className="text-right tabular-nums">{tsh(r.refunds)}</dd>
                <dt className="text-slate-500">Commission</dt><dd className="text-right tabular-nums">{tsh(r.commission)}</dd>
                <dt className="text-slate-500">Payouts sent</dt><dd className="text-right tabular-nums">{tsh(r.payouts)}</dd>
                <dt className="text-slate-500">Invoiced / received</dt><dd className="text-right tabular-nums">{tsh(r.invoiced)} / {tsh(r.received)}</dd>
              </dl>
            </li>
          ))}
        </ul>
        <div className="hidden xl:block">
          <Table head={['Month', 'Paid sales', 'Shop sales', 'Refunds', 'After refunds', 'Commission', 'Payouts sent', 'Invoiced', 'Received']} loading={loading && !data}>
            {shown.map((r) => (
              <tr key={r.month} className="hover:bg-slate-50">
                <td className={`${td} font-semibold`}>{monthName(r.month)}<span className="mt-1 block h-1.5 rounded-full bg-emerald-100"><span className="block h-1.5 rounded-full bg-emerald-500" style={{ width: `${(r.sales / max) * 100}%` }} /></span></td>
                <td className={`${td} tabular-nums`}>{r.orders}</td>
                <td className={`${td} tabular-nums`}>{tsh(r.sales)}</td>
                <td className={`${td} tabular-nums text-slate-600`}>{tsh(r.refunds)}</td>
                <td className={`${td} tabular-nums font-semibold`}>{tsh(r.net)}</td>
                <td className={`${td} tabular-nums`}>{tsh(r.commission)}</td>
                <td className={`${td} tabular-nums text-slate-600`}>{tsh(r.payouts)}</td>
                <td className={`${td} tabular-nums`}>{tsh(r.invoiced)}</td>
                <td className={`${td} tabular-nums`}>{tsh(r.received)}</td>
              </tr>
            ))}
          </Table>
        </div>
        <Pager page={page} total={rows.length} pageSize={12} onPage={setPage} />
      </Card>

      <Card title="Download for Excel" className="mt-5">
        <div className="mb-4 flex flex-wrap gap-3">
          <Field label="From (optional)"><input type="date" className={`${input} w-auto`} value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="To (optional)"><input type="date" className={`${input} w-auto`} value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
        <ul className="grid gap-3 md:grid-cols-3">
          {EXPORTS.map((x) => (
            <li key={x.type} className="flex flex-col rounded-xl border border-slate-200 p-4">
              <b className="text-sm">{x.label}</b>
              <span className="mt-1 flex-1 text-xs text-slate-500">{x.text}</span>
              <a href={`/api/export?type=${x.type}${range}`} className="mt-3"><Btn small><Download className="h-3.5 w-3.5" /> Download CSV</Btn></a>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-500">Files open in Excel or Google Sheets. They contain customer names and phone numbers: keep them private.</p>
      </Card>
    </>
  )
}
