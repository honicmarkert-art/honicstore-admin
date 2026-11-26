"use client"

import { useState } from 'react'
import Link from 'next/link'
import { Star, Trash2 } from 'lucide-react'
import { Btn, Card, Empty, Notice, PageHeader, Tabs, send, ago, useAdmin } from '@/components/kit'

type Review = { id: string; product_id: number; product: string; reviewer: string; rating: number; comment: string | null; created_at: string }
type F = '0' | '1' | '2' | '3' | '4' | '5'

export default function ReviewsPage() {
  const [rating, setRating] = useState<F>('0')
  const { data, loading, setData } = useAdmin<{ reviews: Review[] }>(`/api/reviews?rating=${rating}`)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  const remove = async (r: Review) => {
    if (!confirm('Remove this review? Use this for spam, abuse or personal details, not for honest bad reviews.')) return
    setBusy(r.id); setMsg(null)
    try { await send(`/api/reviews/${r.id}`, 'DELETE'); setData((d) => d ? { reviews: d.reviews.filter((x) => x.id !== r.id) } : d) }
    catch (e) { setMsg(e instanceof Error ? e.message : 'Failed') } finally { setBusy(null) }
  }

  return (
    <>
      <PageHeader title="Reviews" text="What customers say about products. Remove only spam, abuse or personal details; honest low ratings help shoppers trust the store." />
      {msg && <div className="mb-4"><Notice tone="error">{msg}</Notice></div>}
      <div className="mb-4"><Tabs<F> value={rating} onChange={setRating} items={[{ id: '0', label: 'All' }, ...(['5', '4', '3', '2', '1'] as const).map((n) => ({ id: n, label: `${n} ★` }))]} /></div>
      {loading && !data ? <div className="h-40 animate-pulse rounded-2xl bg-white" /> : !data?.reviews.length ? <Card><Empty>No reviews here.</Empty></Card> : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {data.reviews.map((r) => (
            <li key={r.id}>
              <Card className="h-full">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-0.5" aria-label={`${r.rating} of 5 stars`}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} className={`h-4 w-4 ${n <= r.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-200'}`} />)}</p>
                    <Link href={`/products/${r.product_id}`} className="mt-1 line-clamp-1 text-sm font-semibold hover:text-orange-600">{r.product}</Link>
                    <p className="text-xs text-slate-500">{r.reviewer} · {ago(r.created_at)}</p>
                  </div>
                  <Btn small variant="ghost" busy={busy === r.id} aria-label="Remove review" onClick={() => remove(r)}><Trash2 className="h-4 w-4" /></Btn>
                </div>
                {r.comment && <p className="mt-3 whitespace-pre-line text-sm text-slate-700">{r.comment}</p>}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
