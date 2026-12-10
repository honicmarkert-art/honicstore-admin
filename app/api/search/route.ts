import { withAdmin, adminJson } from '@/lib/route'
import { blankMoney } from '@/lib/hide-money'
import { editorHref, KIND_LABEL, isKind, type DocScope } from '@/lib/documents'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type Hit = { type: 'order' | 'customer' | 'seller' | 'product' | 'document'; title: string; sub: string; href: string }

/**
 * GET /api/search?q= -> up to 6 matches each of orders (number, customer name, phone, email),
 * people (name, email, phone), products (name, SKU, ID) and documents (number, client).
 */
export const GET = withAdmin(async ({ db, request, profile }) => {
  const staff = profile.role !== 'owner' // staff never see money amounts (lib/hide-money.ts)
  const raw = (request.nextUrl.searchParams.get('q') || '').trim().slice(0, 60)
  // characters that would change the PostgREST filter are removed; % and _ are literal-escaped away
  const q = raw.replace(/[%_,()*:"'\\]/g, ' ').replace(/\s+/g, ' ').trim()
  if (q.length < 2) return adminJson({ hits: [] })
  const like = `%${q}%`
  const digits = q.replace(/\D/g, '')
  const phone = digits.length >= 6 ? `%${digits.slice(-9)}%` : null // match 07…, 2557…, +255 7…

  const [orders, people, products, docs] = await Promise.all([
    db.from('orders').select('id, order_number, total_amount, payment_status, status, created_at, shipping_address')
      .or([`order_number.ilike.${like}`, `shipping_address->>fullName.ilike.${like}`, `shipping_address->>email.ilike.${like}`, ...(phone ? [`shipping_address->>phone.ilike.${phone}`] : [])].join(','))
      .order('created_at', { ascending: false }).limit(6),
    db.from('profiles').select('id, full_name, company_name, email, phone, is_supplier')
      .or([`full_name.ilike.${like}`, `company_name.ilike.${like}`, `email.ilike.${like}`, ...(phone ? [`phone.ilike.${phone}`] : [])].join(','))
      .limit(6),
    db.from('products').select('id, name, sku, price, is_hidden')
      .or([`name.ilike.${like}`, `sku.ilike.${like}`, ...(/^\d{1,12}$/.test(q) ? [`id.eq.${q}`] : [])].join(','))
      .order('updated_at', { ascending: false }).limit(6),
    db.from('invoices').select('id, invoice_number, client_name, document_kind, dashboard_scope, is_void')
      .eq('is_usage_record', false).or(`invoice_number.ilike.${like},client_name.ilike.${like}`)
      .order('created_at', { ascending: false }).limit(6),
  ])

  const tsh = (n: unknown) => `TSh ${Math.round(Number(n) || 0).toLocaleString('en-US')}`
  const hits: Hit[] = [
    ...(orders.data || []).map((o) => {
      const a = (o.shipping_address || {}) as { fullName?: string; phone?: string }
      return { type: 'order' as const, title: `Order ${o.order_number}`, sub: [a.fullName, a.phone, staff ? '' : tsh(o.total_amount), o.payment_status === 'paid' ? 'paid' : o.payment_status].filter(Boolean).join(' · '), href: `/orders/${o.id}` }
    }),
    ...(people.data || []).map((p) => (p.is_supplier
      ? { type: 'seller' as const, title: p.company_name || p.full_name || 'Seller', sub: [p.email, p.phone].filter(Boolean).join(' · '), href: `/sellers?q=${encodeURIComponent(p.email || p.company_name || '')}` }
      : { type: 'customer' as const, title: p.full_name || p.email || 'Customer', sub: [p.email, p.phone].filter(Boolean).join(' · '), href: `/customers/${p.id}` })),
    ...(products.data || []).map((p) => ({ type: 'product' as const, title: p.name, sub: [`#${p.id}`, p.sku, tsh(p.price), p.is_hidden ? 'hidden' : ''].filter(Boolean).join(' · '), href: `/products/${p.id}` })),
    ...(docs.data || []).filter((d) => isKind(d.document_kind)).map((d) => ({
      type: 'document' as const, title: `${KIND_LABEL[d.document_kind as keyof typeof KIND_LABEL]} ${d.invoice_number || ''}`.trim(),
      sub: [d.client_name, d.dashboard_scope === 'project' ? 'Honic Projects' : '', d.is_void ? 'VOID' : ''].filter(Boolean).join(' · '),
      href: editorHref(d.document_kind as keyof typeof KIND_LABEL, d.dashboard_scope as DocScope, d.id, 'preview'),
    })),
  ]
  return adminJson({ hits })
})
