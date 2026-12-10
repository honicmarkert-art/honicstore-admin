import { withAdmin, adminJson } from '@/lib/route'
import { blankMoney } from '@/lib/hide-money'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const PAGE = 40

/** GET /api/customers?q=&page= -> shoppers with their order totals. */
export const GET = withAdmin(async ({ db, request, profile }) => {
  const staff = profile.role !== 'owner' // staff never see money amounts (lib/hide-money.ts)
  const sp = request.nextUrl.searchParams
  const q = (sp.get('q') || '').trim().replace(/[%,()]/g, '')
  const page = Math.max(1, Number(sp.get('page')) || 1)
  let query = db.from('profiles').select('id, full_name, email, phone, is_active, is_admin, created_at', { count: 'exact' }).or('is_supplier.is.null,is_supplier.eq.false').order('created_at', { ascending: false })
  if (q) query = query.or(`full_name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%`)
  const { data, count } = await query.range((page - 1) * PAGE, page * PAGE - 1)
  const ids = (data || []).map((p) => p.id)
  const { data: orders } = ids.length ? await db.from('orders').select('user_id, total_amount, payment_status, status').in('user_id', ids) : { data: [] }
  const stats = new Map<string, { orders: number; spent: number }>()
  for (const o of orders || []) {
    const s = stats.get(o.user_id) || { orders: 0, spent: 0 }
    s.orders++
    if (o.payment_status === 'paid' && o.status !== 'cancelled') s.spent += Number(o.total_amount) || 0
    stats.set(o.user_id, s)
  }
  const list = (data || []).map((p) => ({ ...p, ...(stats.get(p.id) || { orders: 0, spent: 0 }) }))
  return adminJson({ customers: staff ? blankMoney(list) : list, total: count || 0, page, pageSize: PAGE })
})
