import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { blankMoney } from '@/lib/hide-money'
import { loadProjects } from '@/lib/projects-server'
import { referenceForCategory } from '@/lib/invoice-sequence'
import { clearInvoiceReadCache } from '@/lib/invoice-read-cache'
import { ProjectInput, clean } from '@/lib/project-input'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type P = { id: string }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** GET /api/projects/[id] -> the project, its money, documents and cost lines. */
export const GET = withAdmin<P>(async ({ db, params, profile }) => {
  const staff = profile.role !== 'owner' // staff never see money amounts (lib/hide-money.ts)
  if (!UUID.test(params.id)) return adminError('Project not found', 404)
  const [p] = await loadProjects(db, { id: params.id })
  return p ? adminJson({ project: staff ? blankMoney(p) : p }) : adminError('Project not found', 404)
})

/** PATCH /api/projects/[id] -> details / stage. A category change also updates its invoices' reference. */
export const PATCH = withAdmin<P>(async ({ db, params, request, audit }) => {
  if (!UUID.test(params.id)) return adminError('Project not found', 404)
  const [b, err] = await readBody(request, ProjectInput.partial())
  if (err) return err
  const { data: before } = await db.from('projects').select('*').eq('id', params.id).maybeSingle()
  if (!before) return adminError('Project not found', 404)
  const patch: Record<string, unknown> = { ...clean(b!), updated_at: new Date().toISOString() }
  // moving to Delivered fills the delivery date if it is empty
  if (b!.stage === 'delivered' && !before.delivered_on && !b!.delivered_on) patch.delivered_on = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10)
  const { error } = await db.from('projects').update(patch).eq('id', params.id)
  if (error) return adminError('Could not save the project', 500)

  if (b!.category !== undefined && b!.category !== before.category) {
    const { data: invs } = await db.from('invoices').select('id, payload').eq('project_id', params.id).eq('document_kind', 'invoice')
    for (const inv of invs || []) {
      const payload = (inv.payload || {}) as Record<string, unknown>
      if (payload.voided) continue
      const ref = b!.category ? await referenceForCategory(db, b!.category, String(payload.referenceNumber || '')) : String(payload.referenceNumber || '')
      await db.from('invoices').update({ payload: { ...payload, projectCategory: b!.category || '', referenceNumber: ref }, updated_at: new Date().toISOString() }).eq('id', inv.id)
    }
    clearInvoiceReadCache()
  }
  const changed = Object.keys(b!).filter((k) => String((b as Record<string, unknown>)[k] ?? '') !== String(before[k] ?? ''))
  await audit(b!.stage && b!.stage !== before.stage ? 'PROJECT_STAGE_CHANGED' : 'PROJECT_UPDATED', { resourceType: 'project', resourceId: params.id, client: before.client_name, fields: changed, ...(b!.stage && b!.stage !== before.stage ? { from: before.stage, to: b!.stage } : {}) })
  return adminJson({ ok: true })
})

/** DELETE /api/projects/[id] -> only an empty project (no documents, no costs); otherwise mark it Cancelled. */
export const DELETE = withAdmin<P>(async ({ db, params, audit }) => {
  if (!UUID.test(params.id)) return adminError('Project not found', 404)
  const [{ count: docs }, { count: costs }] = await Promise.all([
    db.from('invoices').select('id', { count: 'exact', head: true }).eq('project_id', params.id),
    db.from('project_costs').select('id', { count: 'exact', head: true }).eq('project_id', params.id),
  ])
  if (docs || costs) return adminError('This project has documents or costs. Set its stage to Cancelled instead.')
  const { data } = await db.from('projects').delete().eq('id', params.id).select('client_name').maybeSingle()
  if (!data) return adminError('Project not found', 404)
  await audit('PROJECT_DELETED', { resourceType: 'project', resourceId: params.id, client: data.client_name })
  return adminJson({ ok: true })
})
