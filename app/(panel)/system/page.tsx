"use client"

import { CheckCircle2, CircleDashed, ExternalLink, XCircle } from 'lucide-react'
import { Badge, Card, Notice, PageHeader, useAdmin } from '@/components/kit'

type Check = { key: string; label: string; ok: boolean; hint?: string; optional?: boolean; app: 'admin' | 'shop' }
type Res = { checks: Check[]; shop: { url: string; reachable: boolean }; environment: string }

function List({ items }: { items: Check[] }) {
  return (
    <ul className="divide-y divide-slate-100">
      {items.map((c) => (
        <li key={c.app + c.key} className="flex items-start gap-3 py-3">
          {c.ok ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" /> : c.optional ? <CircleDashed className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" /> : <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{c.label}{c.optional && <span className="ml-1.5 text-xs font-normal text-slate-400">optional</span>}</p>
            {!c.ok && c.hint && <p className="text-xs text-slate-500">{c.hint}</p>}
          </div>
          <span className={`text-xs font-semibold ${c.ok ? 'text-emerald-700' : c.optional ? 'text-slate-400' : 'text-red-600'}`}>{c.ok ? 'On' : 'Off'}</span>
        </li>
      ))}
    </ul>
  )
}

export default function SystemPage() {
  const { data, loading } = useAdmin<Res>('/api/system')
  const count = (app: Check['app']) => data?.checks.filter((c) => c.app === app && !c.ok && !c.optional).length || 0
  const title = (n: number, name: string) => (n ? `${name}: ${n} need${n === 1 ? 's' : ''} attention` : `${name}: everything required is set up`)
  return (
    <>
      <PageHeader title="System" text="Which services the admin app and the shop are connected to. Only names are checked; secret values are never shown.">
        {data && <Badge tone="blue">{data.environment}</Badge>}
      </PageHeader>
      {loading && !data ? <div className="h-64 animate-pulse rounded-2xl bg-white" /> : data && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card title={title(count('admin'), 'Admin app')}><List items={data.checks.filter((c) => c.app === 'admin')} /></Card>
          <Card title={data.shop.reachable ? title(count('shop'), 'Shop') : 'Shop'} action={<a href={data.shop.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-orange-600">Open <ExternalLink className="h-3 w-3" /></a>}>
            {data.shop.reachable ? <List items={data.checks.filter((c) => c.app === 'shop')} />
              : <Notice tone="error">Could not reach the shop at {data.shop.url}. Check that it is running and that the shop has the SHA-256 fingerprint of this app&apos;s SHOP_REVALIDATE_SECRET (SHOP_REVALIDATE_SECRET_SHA256).</Notice>}
          </Card>
        </div>
      )}
    </>
  )
}
