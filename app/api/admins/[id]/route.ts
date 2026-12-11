import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'
import { clientIp } from '@/lib/client-ip'
import { alertOwners, ownerCount } from '@/lib/admins'
import { STAFF_PASSWORD } from '@/lib/password-rules'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type P = { id: string }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function member(db: Parameters<Parameters<typeof withAdmin>[0]>[0]['db'], id: string) {
  const [{ data: p }, { data: r }] = await Promise.all([
    db.from('profiles').select('id, full_name, email, is_admin').eq('id', id).maybeSingle(),
    db.from('admin_roles').select('role, can_documents, can_project_finance').eq('user_id', id).maybeSingle(),
  ])
  return p?.is_admin ? { ...p, role: r?.role === 'owner' ? 'owner' : 'staff', documents: r?.can_documents === true, finance: r?.can_project_finance === true } : null
}

/** PATCH /api/admins/[id] { role } -> change someone else's role (the last owner always stays owner).
 *  PATCH /api/admins/[id] { password } -> set a new password for a staff member (e.g. they forgot it).
 *  PATCH /api/admins/[id] { documents } -> allow or stop a staff member using the documents area.
 *  PATCH /api/admins/[id] { finance } -> allow or stop a staff member seeing project finance Overview and Invoices. */
export const PATCH = withAdmin<P>(async ({ db, params, request, user, audit }) => {
  if (!UUID.test(params.id)) return adminError('Not found', 404)
  if (params.id === user.id) return adminError('You cannot change your own role or password here. Use Your account for your password.')
  const [b, err] = await readBody(request, z.object({ role: z.enum(['owner', 'staff']).optional(), password: STAFF_PASSWORD.optional(), documents: z.boolean().optional(), finance: z.boolean().optional() }).refine((x) => [x.role, x.password, x.documents, x.finance].filter((v) => v !== undefined).length === 1, 'Send one change at a time'))
  if (err) return err
  const m = await member(db, params.id)
  if (!m) return adminError('Not found', 404)
  if (b!.finance !== undefined) {
    if (m.role !== 'staff') return adminError('Owners always see project finance.')
    // keep the documents setting as it is (upsert writes the whole row's given columns only)
    const { error } = await db.from('admin_roles').upsert({ user_id: params.id, role: 'staff', can_project_finance: b!.finance, created_by: user.id, updated_at: new Date().toISOString() })
    if (error) return adminError('Could not save the change', 500)
    await audit('TEAM_PROJECT_FINANCE_ACCESS', { resourceType: 'admin', resourceId: params.id, email: m.email, finance: b!.finance })
    await alertOwners(db, `${m.full_name || m.email} can ${b!.finance ? 'now' : 'no longer'} see project finance.`, clientIp(request))
    return adminJson({ ok: true })
  }
  if (b!.documents !== undefined) {
    if (m.role !== 'staff') return adminError('Owners always have documents.')
    const { error } = await db.from('admin_roles').upsert({ user_id: params.id, role: 'staff', can_documents: b!.documents, created_by: user.id, updated_at: new Date().toISOString() })
    if (error) return adminError('Could not save the change', 500)
    await audit('TEAM_DOCUMENTS_ACCESS', { resourceType: 'admin', resourceId: params.id, email: m.email, documents: b!.documents })
    await alertOwners(db, `${m.full_name || m.email} can ${b!.documents ? 'now' : 'no longer'} use documents.`, clientIp(request))
    return adminJson({ ok: true })
  }
  if (b!.password) {
    // owners change their own password themselves (Your account); another owner's password is never set here
    if (m.role !== 'staff') return adminError('Only a staff member\'s password can be set here. Owners change their own under Your account.')
    const { error } = await db.auth.admin.updateUserById(params.id, { password: b!.password })
    if (error) return adminError(/password/i.test(error.message) ? 'That password is too weak. Use at least 10 characters with letters and numbers.' : 'Could not set the password', 400)
    await audit('TEAM_PASSWORD_SET', { resourceType: 'admin', resourceId: params.id, email: m.email })
    await alertOwners(db, `A new password was set for ${m.full_name || m.email} by an owner.`, clientIp(request))
    return adminJson({ ok: true })
  }
  const role = b!.role!
  if (m.role === role) return adminJson({ ok: true })
  if (m.role === 'owner' && (await ownerCount(db)) <= 1) return adminError('There must always be at least one owner.')
  const { error } = await db.from('admin_roles').upsert({ user_id: params.id, role: role, created_by: user.id, updated_at: new Date().toISOString() })
  if (error) return adminError('Could not change the role', 500)
  await audit('TEAM_ROLE_CHANGED', { resourceType: 'admin', resourceId: params.id, email: m.email, from: m.role, to: role })
  await alertOwners(db, `${m.full_name || m.email} is now ${role} (was ${m.role}).`, clientIp(request))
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
