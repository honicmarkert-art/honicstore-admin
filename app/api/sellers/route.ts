import { withAdmin, adminJson } from '@/lib/route'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /api/sellers?q=&filter=to_verify|active|inactive -> seller accounts with product counts. */
export const GET = withAdmin(async ({ db, request }) => {
  const sp = request.nextUrl.searchParams
  const q = (sp.get('q') || '').trim().replace(/[%,()]/g, '')
  let query = db.from('profiles').select('id, full_name, email, phone, company_name, location, region, is_verified, is_active, supplier_plan_id, payment_status, created_at, tin_or_nida, business_tin_certificate_url, company_certificate_url, nida_card_front_url, nida_card_rear_url, self_picture_url').eq('is_supplier', true).order('created_at', { ascending: false })
  if (q) query = query.or(`company_name.ilike.%${q}%,full_name.ilike.%${q}%,email.ilike.%${q}%`)
  if (sp.get('filter') === 'to_verify') query = query.eq('is_verified', false)
  if (sp.get('filter') === 'active') query = query.eq('is_active', true)
  if (sp.get('filter') === 'inactive') query = query.eq('is_active', false)
  const [{ data: sellers }, { data: plans }, { data: prods }] = await Promise.all([
    query.limit(500),
    db.from('supplier_plans').select('id, name'),
    db.from('products').select('supplier_id').not('supplier_id', 'is', null),
  ])
  const planName = new Map((plans || []).map((p) => [p.id, p.name]))
  const counts = new Map<string, number>()
  for (const p of prods || []) counts.set(p.supplier_id, (counts.get(p.supplier_id) || 0) + 1)
  return adminJson({
    sellers: (sellers || []).map((s) => ({
      ...s, plan: s.supplier_plan_id ? planName.get(s.supplier_plan_id) || null : null, products: counts.get(s.id) || 0,
      documents: [s.business_tin_certificate_url, s.company_certificate_url, s.nida_card_front_url, s.nida_card_rear_url, s.self_picture_url].filter(Boolean).length,
      business_tin_certificate_url: undefined, company_certificate_url: undefined, nida_card_front_url: undefined, nida_card_rear_url: undefined, self_picture_url: undefined,
    })),
  })
})
