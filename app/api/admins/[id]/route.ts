import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'
import { clientIp } from '@/lib/client-ip'
import { alertOwners, ownerCount } from '@/lib/admins'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type P = { id: string }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function member(db: Parameters<Parameters<typeof withAdmin>[0]>[0]['db'], id: string) {
  const [{ data: p }, { data: r }] = await Promise.all([
    db.from('profiles').select('id, full_name, email, is_admin').eq('id', id).maybeSingle(),
    db.from('admin_roles').select('role').eq('user_id', id).maybeSingle(),
  ])
  return p?.is_admin ? { ...p, role: r?.role === 'owner' ? 'owner' : 'staff' } : null
}

/** PATCH /api/admins/[id] { role } -> change someone else's role (the last owner always stays owner). */
export const PATCH = withAdmin<P>(async ({ db, params, request, user, audit }) => {
  if (!UUID.test(params.id)) return adminError('Not found', 404)
  if (params.id === user.id) return adminError('You cannot change your own role. Ask another owner.')
  const [b, err] = await readBody(request, z.object({ role: z.enum(['owner', 'staff']) }))
  if (err) return err
  const m = await member(db, params.id)
  if (!m) return adminError('Not found', 404)
  if (m.role === b!.role) return adminJson({ ok: true })
  if (m.role === 'owner' && (await ownerCount(db)) <= 1) return adminError('There must always be at least one owner.')
  const { error } = await db.from('admin_roles').upsert({ user_id: params.id, role: b!.role, created_by: user.id, updated_at: new Date().toISOString() })
  if (error) return adminError('Could not change the role', 500)
  await audit('TEAM_ROLE_CHANGED', { resourceType: 'admin', resourceId: params.id, email: m.email, from: m.role, to: b!.role })
  await alertOwners(db, `${m.full_name || m.email} is now ${b!.role} (was ${m.role}).`, clientIp(request))
  return adminJson({ ok: true })
})

/** DELETE /api/admins/[id] -> remove admin access (the account itself stays as a normal shop account). */
export const DELETE = withAdmin<P>(async ({ db, params, request, user, audit }) => {
  if (!UUID.test(params.id)) return adminError('Not found', 404)
  if (params.id === user.id) return adminError('You cannot remove yourself. Ask another owner.')
  const m = await member(db, params.id)
  if (!m) return adminError('Not found', 404)
  if (m.role === 'owner' && (await ownerCount(db)) <= 1) return adminError('There must always be at least one owner.')
  const { error } = await db.from('profiles').update({ is_admin: false }).eq('id', params.id)
  if (error) return adminError('Could not remove access', 500)
  await db.from('admin_roles').delete().eq('user_id', params.id)
  // their admin session stops working on the next request (every request checks is_admin)
  await audit('TEAM_MEMBER_REMOVED', { resourceType: 'admin', resourceId: params.id, email: m.email, role: m.role })
  await alertOwners(db, `${m.full_name || m.email} was removed from the admin team.`, clientIp(request))
  return adminJson({ ok: true })
})
