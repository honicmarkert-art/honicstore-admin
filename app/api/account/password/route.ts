import { createClient } from '@supabase/supabase-js'
import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'
import { enhancedRateLimit } from '@/lib/enhanced-rate-limit'
import { STAFF_PASSWORD } from '@/lib/password-rules'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const Body = z.object({ current: z.string().min(1, 'Enter your current password').max(200), next: STAFF_PASSWORD })

/**
 * POST /api/account/password { current, next } -> change your own admin password (staff and owners).
 * The current password is checked first, on a throwaway client, so this session is not touched.
 */
export const POST = withAdmin(async ({ db, request, user, audit }) => {
  const limit = await enhancedRateLimit(request)
  if (!limit.allowed) return adminError('Too many attempts. Try again later.', 429)
  const [b, err] = await readBody(request, Body)
  if (err) return err
  if (b!.current === b!.next) return adminError('The new password must be different from the current one.')
  const email = user.email
  if (!email) return adminError('This account has no email, so its password cannot be changed here.')

  const check = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: ok, error: wrong } = await check.auth.signInWithPassword({ email, password: b!.current })
  if (wrong || ok.user?.id !== user.id) {
    await audit('ACCOUNT_PASSWORD_CHANGE_FAILED', { resourceType: 'admin', resourceId: user.id })
    return adminError('Your current password is not right.', 400)
  }
  await check.auth.signOut({ scope: 'local' }).catch(() => null)

  const { error } = await db.auth.admin.updateUserById(user.id, { password: b!.next })
  if (error) return adminError(/password/i.test(error.message) ? 'That password is too weak. Use at least 10 characters with letters and numbers.' : 'Could not change the password', 400)
  await audit('ACCOUNT_PASSWORD_CHANGED', { resourceType: 'admin', resourceId: user.id })
  return adminJson({ ok: true })
})
