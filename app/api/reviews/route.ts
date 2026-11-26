import { withAdmin, adminJson } from '@/lib/route'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /api/reviews?rating=1..5 -> latest product reviews with product and reviewer. */
export const GET = withAdmin(async ({ db, request }) => {
  const rating = Number(request.nextUrl.searchParams.get('rating')) || 0
  let q = db.from('product_reviews').select('id, product_id, user_id, rating, comment, created_at').order('created_at', { ascending: false }).limit(200)
  if (rating >= 1 && rating <= 5) q = q.eq('rating', rating)
  const { data } = await q
  const rows = data || []
  const pids = [...new Set(rows.map((r) => r.product_id))]
  const uids = [...new Set(rows.map((r) => r.user_id).filter(Boolean))]
  const [{ data: prods }, { data: people }] = await Promise.all([
    pids.length ? db.from('products').select('id, name').in('id', pids) : Promise.resolve({ data: [] as { id: number; name: string }[] }),
    uids.length ? db.from('profiles').select('id, full_name').in('id', uids) : Promise.resolve({ data: [] as { id: string; full_name: string }[] }),
  ])
  const pn = new Map((prods || []).map((p) => [p.id, p.name]))
  const un = new Map((people || []).map((p) => [p.id, p.full_name]))
  return adminJson({ reviews: rows.map((r) => ({ ...r, product: pn.get(r.product_id) || `#${r.product_id}`, reviewer: un.get(r.user_id) || 'Customer' })) })
})
