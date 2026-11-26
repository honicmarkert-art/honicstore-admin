"use client"

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import { Badge, Card, Empty, PageHeader, Pager, Table, input, td, tsh, ago, useAdmin } from '@/components/kit'

type C = { id: string; full_name: string | null; email: string | null; phone: string | null; is_active: boolean | null; is_admin: boolean; created_at: string; orders: number; spent: number }

export default function CustomersPage() {
  const router = useRouter()
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const [page, setPage] = useState(1)
  useEffect(() => { const t = setTimeout(() => { setTerm(q.trim()); setPage(1) }, 300); return () => clearTimeout(t) }, [q])
  const { data, loading, error } = useAdmin<{ customers: C[]; total: number; page: number; pageSize: number }>(`/api/customers?page=${page}&q=${encodeURIComponent(term)}`)

  return (
    <>
      <PageHeader title="Customers" text={data ? `${data.total} accounts. Guests who checked out without an account appear in Orders.` : 'Shopper accounts.'} />
      <Card pad={false}>
        <div className="border-b border-slate-100 p-4"><label className="relative block max-w-md"><span className="sr-only">Search</span><Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, email or phone" className={`${input} pl-10`} /></label></div>
        {error && <p className="px-5 py-3 text-sm text-red-600">{error}</p>}
        <Table head={['Customer', 'Phone', 'Orders', 'Spent', 'Joined', '']} loading={loading && !data} empty={data && data.customers.length === 0 ? <Empty>No customers match.</Empty> : null}>
          {data?.customers.map((c) => (
            <tr key={c.id} onClick={() => router.push(`/customers/${c.id}`)} className="cursor-pointer hover:bg-slate-50">
              <td className={td}><Link href={`/customers/${c.id}`} onClick={(e) => e.stopPropagation()} className="font-semibold hover:text-orange-600">{c.full_name || '—'}</Link><span className="block text-xs text-slate-500">{c.email}</span></td>
              <td className={`${td} text-slate-600`}>{c.phone || '—'}</td>
              <td className={`${td} tabular-nums`}>{c.orders}</td>
              <td className={`${td} whitespace-nowrap font-semibold tabular-nums`}>{tsh(c.spent)}</td>
              <td className={`${td} whitespace-nowrap text-slate-500`}>{ago(c.created_at)}</td>
              <td className={`${td} text-right`}>{c.is_admin ? <Badge tone="violet">Admin</Badge> : c.is_active === false ? <Badge tone="red">Blocked</Badge> : null}</td>
            </tr>
          ))}
        </Table>
        {data && <Pager page={data.page} total={data.total} pageSize={data.pageSize} onPage={setPage} />}
      </Card>
    </>
  )
}
