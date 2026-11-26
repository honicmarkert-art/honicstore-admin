import { revalidateShop } from '@/lib/shop'
import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { PLAN_COLUMNS, PlanInput } from '@/lib/plans'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /api/plans -> every seller plan with its features and how many sellers are on it. */
export const GET = withAdmin(async ({ db }) => {
  const [{ data: plans, error }, { data: features }, { data: sellers }] = await Promise.all([
    db.from('supplier_plans').select(PLAN_COLUMNS).order('display_order'),
    db.from('supplier_plan_features').select('id, plan_id, feature_name, feature_description, is_included, display_order').order('display_order'),
    db.from('profiles').select('supplier_plan_id').eq('is_supplier', true).not('supplier_plan_id', 'is', null),
  ])
  if (error) return adminError('Could not load plans', 500)
  const count = new Map<string, number>()
  for (const s of sellers || []) count.set(s.supplier_plan_id as string, (count.get(s.supplier_plan_id as string) || 0) + 1)
  return adminJson({
    plans: (plans || []).map((p) => ({ ...p, sellers: count.get(p.id) || 0, features: (features || []).filter((f) => f.plan_id === p.id) })),
  })
})

/** POST /api/plans -> new plan. */
export const POST = withAdmin(async ({ db, request, audit }) => {
  const [b, err] = await readBody(request, PlanInput)
  if (err) return err
  const { features, ...plan } = b!
  const { data: clash } = await db.from('supplier_plans').select('id').eq('slug', plan.slug).maybeSingle()
  if (clash) return adminError('Another plan already uses that short name (slug).')
  const { data, error } = await db.from('supplier_plans').insert({ ...plan, description: plan.description || null, term: 'month', features: [] }).select('id').single()
  if (error || !data) return adminError('Could not create the plan', 500)
  if (features.length) {
    const { error: fErr } = await db.from('supplier_plan_features').insert(features.map((f, i) => ({ ...f, feature_description: f.feature_description || null, plan_id: data.id, display_order: i + 1 })))
    if (fErr) return adminError('Plan created, but its features could not be saved. Open it and save again.', 500)
  }
  await audit('PLAN_CREATED', { resourceType: 'supplier_plan', resourceId: data.id, name: plan.name, commission: plan.commission_rate, price: plan.price })
  revalidateShop('/become-supplier')
  return adminJson({ id: data.id })
})
