import { withAdmin, adminJson } from '@/lib/route'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /api/offers?status=new|all -> latest price offers */
export const GET = withAdmin(async ({ db, request }) => {
  const status = request.nextUrl.searchParams.get('status') || 'new'
  let q = db.from('price_offers').select('*').order('created_at', { ascending: false }).limit(100)
  if (status !== 'all') q = q.eq('status', status)
  const { data, error } = await q
  if (error) return adminJson({ error: 'Could not load offers' }, 500)
  return adminJson({ offers: data || [] })
})
