import { revalidateShop } from '@/lib/shop'
import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { PLAN_COLUMNS, PlanInput } from '@/lib/plans'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type P = { id: string }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** PATCH /api/plans/[id] -> save the plan and replace its feature list. */
export const PATCH = withAdmin<P>(async ({ db, params, request, audit }) => {
  if (!UUID.test(params.id)) return adminError('Plan not found', 404)
  const [b, err] = await readBody(request, PlanInput)
  if (err) return err
  const { data: before } = await db.from('supplier_plans').select(PLAN_COLUMNS).eq('id', params.id).maybeSingle()
  if (!before) return adminError('Plan not found', 404)
  const { features, ...plan } = b!
  const { data: clash } = await db.from('supplier_plans').select('id').eq('slug', plan.slug).neq('id', params.id).maybeSingle()
  if (clash) return adminError('Another plan already uses that short name (slug).')

  const { error } = await db.from('supplier_plans').update({ ...plan, description: plan.description || null, updated_at: new Date().toISOString() }).eq('id', params.id)
  if (error) return adminError('Could not save the plan', 500)
  // replace features: insert the new list first, then remove the old rows, so a failure never leaves the plan empty
  const { data: old } = await db.from('supplier_plan_features').select('id').eq('plan_id', params.id)
  if (features.length) {
    const { error: fErr } = await db.from('supplier_plan_features').insert(features.map((f, i) => ({ ...f, feature_description: f.feature_description || null, plan_id: params.id, display_order: i + 1 })))
    if (fErr) return adminError('Plan saved, but its features could not be saved. Try again.', 500)
  }
  if (old?.length) await db.from('supplier_plan_features').delete().in('id', old.map((o) => o.id))

  const changed = (Object.keys(plan) as (keyof typeof plan)[]).filter((k) => String(plan[k] ?? '') !== String((before as Record<string, unknown>)[k] ?? ''))
  await audit('PLAN_UPDATED', {
    resourceType: 'supplier_plan', resourceId: params.id, name: plan.name, fields: changed,
    ...(changed.includes('commission_rate') ? { commissionFrom: before.commission_rate, commissionTo: plan.commission_rate } : {}),
  })
  revalidateShop('/become-supplier')
  return adminJson({ ok: true })
})

/** DELETE /api/plans/[id] -> only when no seller is on the plan (otherwise turn it off instead). */
export const DELETE = withAdmin<P>(async ({ db, params, audit }) => {
  if (!UUID.test(params.id)) return adminError('Plan not found', 404)
  const { data: plan } = await db.from('supplier_plans').select('id, name').eq('id', params.id).maybeSingle()
  if (!plan) return adminError('Plan not found', 404)
  const { count } = await db.from('profiles').select('id', { count: 'exact', head: true }).eq('supplier_plan_id', params.id)
  if (count) return adminError(`${count} seller${count === 1 ? ' is' : 's are'} on this plan. Move them to another plan first, or turn the plan off so new sellers can't choose it.`)
  await db.from('supplier_plan_features').delete().eq('plan_id', params.id)
  const { error } = await db.from('supplier_plans').delete().eq('id', params.id)
  if (error) return adminError('Could not delete the plan', 500)
  await audit('PLAN_DELETED', { resourceType: 'supplier_plan', resourceId: params.id, name: plan.name })
  revalidateShop('/become-supplier')
  return adminJson({ ok: true })
})
