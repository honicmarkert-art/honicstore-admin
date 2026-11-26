"use client"

import { Suspense, use } from 'react'
import { useSearchParams } from 'next/navigation'
import { ExternalLink } from 'lucide-react'
import { Btn, Notice, PageHeader, useAdmin } from '@/components/kit'
import { ProductForm, type ProductData } from '@/components/product-form'
import { VariantsEditor } from '@/components/variants-editor'

type Res = { product: ProductData & { id: number; slug: string | null; supplier_id: string | null; sold_count: number; views: number; isHonic: boolean }; variants: number }
const SHOP_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://honiccompanystore.com').replace(/\/$/, '')

function EditInner({ id }: { id: string }) {
  const sp = useSearchParams()
  const { data, error, reload } = useAdmin<Res>(`/api/products/${id}`)
  if (error) return <Notice tone="error">{error}</Notice>
  if (!data) return <div className="h-96 animate-pulse rounded-2xl bg-white" />
  const p = data.product
  return (
    <>
      <PageHeader back={{ href: '/products', label: 'Products' }} title={p.name} text={`#${p.id} · ${p.sold_count || 0} sold · ${p.views || 0} views${p.isHonic ? ' · official Honic' : ' · listed by a seller'}`}>
        <a href={`${SHOP_URL}/products/${p.slug || p.id}`} target="_blank" rel="noopener noreferrer"><Btn><ExternalLink className="h-4 w-4" /> View in shop</Btn></a>
      </PageHeader>
      {sp.get('created') && <div className="mb-4"><Notice tone="ok">Product created. Add options below if it comes in sizes, colours or models.</Notice></div>}
      <ProductForm key={data.variants} id={p.id} initial={p} variants={data.variants} />
      <div className="mt-5 lg:max-w-[calc(100%-340px)]">
        <VariantsEditor productId={p.id} basePrice={p.price} onChange={reload} />
      </div>
    </>
  )
}

export default function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  return <Suspense fallback={null}><EditInner id={id} /></Suspense>
}
