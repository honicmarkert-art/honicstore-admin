import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'
import { clientIp } from '@/lib/client-ip'
import { alertOwners } from '@/lib/admins'
import { STAFF_PASSWORD } from '@/lib/password-rules'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const Create = z.object({
  name: z.string().trim().min(2, 'Enter their name').max(120),
  email: z.string().trim().toLowerCase().email('Enter a valid email').max(254),
  password: STAFF_PASSWORD,
  /** may use the documents area (invoices, quotations, delivery notes, reports, agreements) */
  documents: z.boolean().optional().default(false),
  /** may see project finance Overview and Invoices (Spending is open to every account) */
  finance: z.boolean().optional().default(false),
})

/**
 * POST /api/admins/create { name, email, password } -> a new staff account made by an owner (owners only:
 * lib/roles.ts). The owner gives the person this first password; they can change it later under "Your account".
 * They still set up two-step verification on their own phone at first sign-in.
 */
export const POST = withAdmin(async ({ db, request, user, audit }) => {
  const [b, err] = await readBody(request, Create)
  if (err) return err
  const { data: existing } = await db.from('profiles').select('id').ilike('email', b!.email).maybeSingle()
  if (existing) return adminError('An account with that email already exists. Use "Add existing account" instead.')

  const { data, error } = await db.auth.admin.createUser({ email: b!.email, password: b!.password, email_confirm: true, user_metadata: { full_name: b!.name } })
  if (error || !data.user) {
    if (/already|registered|exists/i.test(error?.message || '')) return adminError('An account with that email already exists. Use "Add existing account" instead.')
    if (/password/i.test(error?.message || '')) return adminError('That password is too weak. Use at least 10 characters with letters and numbers.')
    return adminError('Could not create the account. Try again.', 500)
  }
  const id = data.user.id

  // the sign-up trigger made the profile; make it a staff admin
  const { error: rErr } = await db.from('admin_roles').upsert({ user_id: id, role: 'staff', can_documents: b!.documents, can_project_finance: b!.finance, created_by: user.id, updated_at: new Date().toISOString() })
  const { error: pErr } = rErr ? { error: rErr } : await db.from('profiles').update({ is_admin: true, full_name: b!.name }).eq('id', id)
  if (rErr || pErr) {
    await db.from('admin_roles').delete().eq('user_id', id)
    await db.auth.admin.deleteUser(id).catch(() => null) // nothing half-made is left behind
    return adminError('Could not create the account. Try again.', 500)
  }

  await audit('TEAM_MEMBER_CREATED', { resourceType: 'admin', resourceId: id, email: b!.email, newRole: 'staff', documents: b!.documents, finance: b!.finance })
  await alertOwners(db, `A staff account was created for ${b!.name} (${b!.email}).`, clientIp(request))
  return adminJson({ ok: true, note: 'Give them the email and password. At first sign-in they set up two-step verification on their phone, and they can change the password under "Your account".' })
})
