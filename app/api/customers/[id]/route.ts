import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { blankMoney } from '@/lib/hide-money'
import { z } from '@/lib/zod'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type P = { id: string }
const uuid = /^[0-9a-f-]{36}$/i

/** GET /api/customers/[id] -> profile, orders, consent. */
export const GET = withAdmin<P>(async ({ db, params, profile }) => {
  const staff = profile.role !== 'owner' // staff never see money amounts (lib/hide-money.ts)
  if (!uuid.test(params.id)) return adminError('Not found', 404)
  const { data: p } = await db.from('profiles').select('id, full_name, email, phone, is_active, is_admin, is_supplier, created_at').eq('id', params.id).maybeSingle()
  if (!p) return adminError('Not found', 404)
  const [{ data: orders }, auth, { data: news }] = await Promise.all([
    db.from('orders').select('id, order_number, created_at, total_amount, payment_status, status').eq('user_id', p.id).order('created_at', { ascending: false }).limit(50),
    db.auth.admin.getUserById(p.id).catch(() => ({ data: { user: null } })),
    p.email ? db.from('newsletter_subscriptions').select('status, confirmed_at').eq('email', p.email.toLowerCase()).maybeSingle() : Promise.resolve({ data: null }),
  ])
  const u = auth.data.user
  return adminJson({
    customer: p, orders: staff ? blankMoney(orders || []) : orders || [],
    account: u ? { lastSignIn: u.last_sign_in_at, emailConfirmed: !!u.email_confirmed_at, provider: u.app_metadata?.provider || 'email', banned: !!(u as { banned_until?: string }).banned_until && new Date((u as { banned_until?: string }).banned_until!).getTime() > Date.now() } : null,
    newsletter: news ? (news.status === 'active' && news.confirmed_at ? 'subscribed' : news.status) : 'no',
  })
})

/** PATCH /api/customers/[id] { blocked } -> block / unblock sign-in (never for admins). */
export const PATCH = withAdmin<P>(async ({ db, params, request, user, audit }) => {
  if (!uuid.test(params.id)) return adminError('Not found', 404)
  const [b, err] = await readBody(request, z.object({ blocked: z.boolean() }))
  if (err) return err
  if (params.id === user.id) return adminError('You cannot block your own account.')
  const { data: p } = await db.from('profiles').select('is_admin').eq('id', params.id).maybeSingle()
  if (!p) return adminError('Not found', 404)
  if (p.is_admin) return adminError('Admin accounts cannot be blocked here.', 403)
  const { error } = await db.auth.admin.updateUserById(params.id, { ban_duration: b!.blocked ? '876000h' : 'none' })
  if (error) return adminError('Could not update the account', 500)
  await db.from('profiles').update({ is_active: !b!.blocked }).eq('id', params.id)
  await audit(b!.blocked ? 'CUSTOMER_BLOCKED' : 'CUSTOMER_UNBLOCKED', { resourceType: 'profile', resourceId: params.id })
  return adminJson({ ok: true })
})
