import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'
import { clientIp } from '@/lib/client-ip'
import { alertOwners } from '@/lib/admins'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /api/admins -> the admin team with role, two-step status and last sign-in (owners only). */
export const GET = withAdmin(async ({ db, user }) => {
  const { data: people } = await db.from('profiles').select('id, full_name, email, is_active').eq('is_admin', true).order('full_name')
  const ids = (people || []).map((p) => p.id as string)
  const { data: roles } = ids.length ? await db.from('admin_roles').select('user_id, role, created_at, can_documents, can_project_finance').in('user_id', ids) : { data: [] }
  const role = new Map((roles || []).map((r) => [r.user_id as string, r]))
  const team = await Promise.all((people || []).map(async (p) => {
    const { data } = await db.auth.admin.getUserById(p.id as string).catch(() => ({ data: { user: null } }))
    const u = data?.user
    return {
      id: p.id, name: p.full_name || '', email: p.email || u?.email || '', active: p.is_active !== false,
      role: role.get(p.id as string)?.role === 'owner' ? 'owner' : 'staff', documents: role.get(p.id as string)?.role === 'owner' || role.get(p.id as string)?.can_documents === true,
      finance: role.get(p.id as string)?.role === 'owner' || role.get(p.id as string)?.can_project_finance === true, since: role.get(p.id as string)?.created_at || null,
      twoStep: (u?.factors || []).some((f) => f.status === 'verified'), lastSignIn: u?.last_sign_in_at || null, you: p.id === user.id,
    }
  }))
  return adminJson({ team })
})

const Add = z.object({ email: z.string().trim().toLowerCase().email('Enter a valid email'), role: z.enum(['owner', 'staff']) })

/** POST /api/admins { email, role } -> give an existing Honic account admin access. */
export const POST = withAdmin(async ({ db, request, user, audit }) => {
  const [b, err] = await readBody(request, Add)
  if (err) return err
  const { data: p } = await db.from('profiles').select('id, full_name, email, is_admin, is_active').ilike('email', b!.email).maybeSingle()
  if (!p) return adminError('No Honic account uses that email. Ask them to create an account on the shop first, then add them here.', 404)
  if (p.is_active === false) return adminError('That account is switched off. Switch it on first.')
  if (p.is_admin) return adminError('That person is already on the admin team. Change their role in the list instead.')

  const { error: rErr } = await db.from('admin_roles').upsert({ user_id: p.id, role: b!.role, created_by: user.id, updated_at: new Date().toISOString() })
  if (rErr) return adminError('Could not save the role', 500)
  const { error } = await db.from('profiles').update({ is_admin: true }).eq('id', p.id)
  if (error) { await db.from('admin_roles').delete().eq('user_id', p.id); return adminError('Could not add them', 500) }

  await audit('TEAM_MEMBER_ADDED', { resourceType: 'admin', resourceId: p.id as string, email: p.email, newRole: b!.role })
  await alertOwners(db, `${p.full_name || p.email} was added to the admin team as ${b!.role}.`, clientIp(request))
  return adminJson({ ok: true, note: 'They sign in at this admin address and must set up two-step verification on first sign-in.' })
})
