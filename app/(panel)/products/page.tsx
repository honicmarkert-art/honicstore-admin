"use client"

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Eye, EyeOff, Plus, Search } from 'lucide-react'
import { Badge, Btn, Card, Empty, PageHeader, Pager, Table, input, send, td, tsh, useAdmin } from '@/components/kit'
import { BuyingPrice } from '@/components/buying-price'
import { SellingPrice } from '@/components/selling-price'
import { useIsOwner } from '@/components/role'
import { optimizedImg } from '@/lib/image-optimize'

type P = { id: number; name: string; brand: string | null; sku: string | null; price: number; original_price: number | null; stock_quantity: number | null; in_stock: boolean; image: string | null; category_id: string | null; is_hidden: boolean; is_featured: boolean; supplier_id: string | null; sold_count: number; isHonic: boolean; buying: number | null; estimated: boolean }
type Res = { products: P[]; total: number; page: number; pageSize: number }
type Cat = { id: string; name: string }

function ProductsInner() {
  const router = useRouter()
  const isOwner = useIsOwner()
  const sp = useSearchParams()
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const [stock, setStock] = useState(sp.get('stock') || '')
  const [vis, setVis] = useState('')
  const [owner, setOwner] = useState('')
  const [cat, setCat] = useState('')
  const [page, setPage] = useState(1)
  const [busy, setBusy] = useState<number | null>(null)
  useEffect(() => { const t = setTimeout(() => { setTerm(q.trim()); setPage(1) }, 300); return () => clearTimeout(t) }, [q])
  const url = `/api/products?page=${page}&q=${encodeURIComponent(term)}&stock=${stock}&visibility=${vis}&owner=${owner}&category=${cat}`
  const { data, loading, error, setData } = useAdmin<Res>(url)
  const { data: cats } = useAdmin<{ categories: Cat[] }>('/api/categories')
  const catName = new Map((cats?.categories || []).map((c) => [c.id, c.name]))

  const toggleHidden = async (p: P) => {
    setBusy(p.id)
    try {
      await send(`/api/products/${p.id}`, 'PATCH', { is_hidden: !p.is_hidden })
      setData((d) => d ? { ...d, products: d.products.map((x) => (x.id === p.id ? { ...x, is_hidden: !p.is_hidden } : x)) } : d)
    } catch (e) { alert(e instanceof Error ? e.message : 'Failed') } finally { setBusy(null) }
  }
  const saveBuying = async (p: P, buying: number | null) => {
    const put = (patch: Partial<P>) => setData((d) => d && { ...d, products: d.products.map((x) => (x.id === p.id ? { ...x, ...patch } : x)) })
    put({ buying, estimated: false })
    try { await send('/api/shop-money/costs', 'PATCH', { product_id: p.id, buying }) }
    catch (e) { put({ buying: p.buying, estimated: p.estimated }); alert(`${p.name}: ${e instanceof Error ? e.message : 'buying price not saved'}`) }
  }
  const savePrice = async (p: P, price: number) => {
    const put = (x: number) => setData((d) => d && { ...d, products: d.products.map((y) => (y.id === p.id ? { ...y, price: x } : y)) })
    put(price)
    try { await send(`/api/products/${p.id}`, 'PATCH', { price }) }
    catch (e) { put(p.price); alert(`${p.name}: ${e instanceof Error ? e.message : 'price not saved'}`) }
  }
  const sel = `${input} !w-auto max-w-full py-2`
  const thumb = (p: P, size: string) => (
    <span className={`${size} shrink-0 overflow-hidden rounded-lg border border-slate-100 bg-slate-50`}>
      {p.image && /* eslint-disable-next-line @next/next/no-img-element */ <img src={optimizedImg(p.image, 88)} alt="" className="h-full w-full object-contain" loading="lazy" />}
    </span>
  )
  const stockBadge = (p: P) => (!p.in_stock || (p.stock_quantity ?? 1) <= 0 ? <Badge tone="red">Out</Badge> : (p.stock_quantity ?? 99) <= 3 ? <Badge tone="orange">{p.stock_quantity} left</Badge> : <span className="tabular-nums text-slate-700">{p.stock_quantity ?? '—'}</span>)

  return (
    <>
      <PageHeader title="Products" text={data ? `${data.total} products` : 'Everything in the shop. Hidden products stay in order history but are not shown.'}>
        <Link href="/products/new"><Btn variant="primary"><Plus className="h-4 w-4" /> Add product</Btn></Link>
      </PageHeader>
      <Card pad={false}>
        <div className="flex flex-wrap gap-2 border-b border-slate-100 p-4">
          <label className="relative min-w-[220px] flex-1"><span className="sr-only">Search</span><Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, SKU, brand or ID" className={`${input} pl-10`} /></label>
          <select aria-label="Category" value={cat} onChange={(e) => { setCat(e.target.value); setPage(1) }} className={sel}><option value="">All categories</option>{cats?.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <select aria-label="Stock" value={stock} onChange={(e) => { setStock(e.target.value); setPage(1) }} className={sel}><option value="">Any stock</option><option value="out">Out of stock</option><option value="low">Low (1–3)</option></select>
          <select aria-label="Visibility" value={vis} onChange={(e) => { setVis(e.target.value); setPage(1) }} className={sel}><option value="">Shown & hidden</option><option value="visible">Shown</option><option value="hidden">Hidden</option></select>
          <select aria-label="Seller" value={owner} onChange={(e) => { setOwner(e.target.value); setPage(1) }} className={sel}><option value="">All sellers</option><option value="honic">Official Honic</option><option value="sellers">Other sellers</option></select>
        </div>
        {error && <p className="px-5 py-3 text-sm text-red-600">{error}</p>}
        {/* phones: one card per product */}
        <ul className="divide-y divide-slate-100 md:hidden">
          {loading && !data && <li className="h-40 animate-pulse bg-slate-50" />}
          {data && data.products.length === 0 && <li><Empty>No products match.</Empty></li>}
          {data?.products.map((p) => (
            <li key={p.id} className={`flex flex-wrap items-center gap-3 px-4 py-3 ${p.is_hidden ? 'opacity-60' : ''}`}>
              <Link href={`/products/${p.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                {thumb(p, 'h-14 w-14')}
                <span className="min-w-0">
                  <span className="line-clamp-2 text-sm font-semibold">{p.name}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">{stockBadge(p)}<span>{p.sold_count || 0} sold</span></span>
                </span>
              </Link>
              <Btn small variant="ghost" busy={busy === p.id} onClick={() => toggleHidden(p)} aria-label={p.is_hidden ? 'Show in shop' : 'Hide from shop'}>{p.is_hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</Btn>
              <div className="flex w-full items-start justify-between gap-3 pl-[68px] text-xs text-slate-500"><span className="pt-2">Selling price</span><span className="w-32"><SellingPrice p={p} buying={isOwner ? p.buying : null} onSave={(n) => savePrice(p, n)} /></span></div>
              {isOwner && p.isHonic && <div className="flex w-full items-center justify-between gap-3 pl-[68px] text-xs text-slate-500">Buying price<span className="w-32"><BuyingPrice p={p} onSave={(n) => saveBuying(p, n)} /></span></div>}
            </li>
          ))}
        </ul>
        <div className={`hidden md:block ${isOwner ? 'max-xl:[&_:is(td,th):is(:nth-child(2),:nth-child(6))]:hidden' : ''}`}>{/* room for the buying price */}
        <Table head={['Product', 'Category', ...(isOwner ? ['Buying price'] : []), 'Selling price', 'Stock', 'Sold', '']} loading={loading && !data} empty={data && data.products.length === 0 ? <Empty>No products match.</Empty> : null}>
          {data?.products.map((p) => (
            <tr key={p.id} className={`hover:bg-slate-50 ${p.is_hidden ? 'opacity-60' : ''}`}>
              <td className={td}>
                <Link href={`/products/${p.id}`} className="flex items-center gap-3">
                  {thumb(p, 'h-11 w-11')}
                  <span className="min-w-0"><span className="line-clamp-2 font-semibold text-slate-900 hover:text-orange-600">{p.name}</span><span className="block text-xs text-slate-500">#{p.id}{p.sku ? ` · ${p.sku}` : ''}{p.brand ? ` · ${p.brand}` : ''}</span></span>
                </Link>
              </td>
              <td className={`${td} text-slate-600`}>{(p.category_id && catName.get(p.category_id)) || '—'}</td>
              {isOwner && <td className={td}>{p.isHonic ? <div className="w-28"><BuyingPrice p={p} onSave={(n) => saveBuying(p, n)} /></div> : '—'}</td>}
              <td className={td}><div className="w-28"><SellingPrice p={p} buying={isOwner ? p.buying : null} onSave={(n) => savePrice(p, n)} /></div>{p.original_price && p.original_price > p.price ? <span className="block text-right text-xs text-slate-400 line-through">{tsh(p.original_price)}</span> : null}</td>
              <td className={td}>{stockBadge(p)}</td>
              <td className={`${td} tabular-nums text-slate-600`}>{p.sold_count || 0}</td>
              <td className={`${td} text-right`}>
                <span className="inline-flex items-center gap-1.5">
                  {p.isHonic ? <Badge tone="orange">Honic</Badge> : <Badge>Seller</Badge>}
                  <Btn small variant="ghost" busy={busy === p.id} onClick={() => toggleHidden(p)} title={p.is_hidden ? 'Show in shop' : 'Hide from shop'} aria-label={p.is_hidden ? 'Show in shop' : 'Hide from shop'}>{p.is_hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</Btn>
                  <Btn small onClick={() => router.push(`/products/${p.id}`)}>Edit</Btn>
                </span>
              </td>
            </tr>
          ))}
        </Table>
        </div>
        {data && <Pager page={data.page} total={data.total} pageSize={data.pageSize} onPage={setPage} />}
      </Card>
    </>
  )
}

export default function ProductsPage() {
  return <Suspense fallback={null}><ProductsInner /></Suspense>
}
