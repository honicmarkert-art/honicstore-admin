import type { SupabaseClient } from '@supabase/supabase-js'
import { sendSecurityAlertEmail } from '@/lib/user-email-service'

/** Owners' email addresses (for "admin team changed" alerts). */
export async function ownerEmails(db: SupabaseClient): Promise<string[]> {
  const { data: roles } = await db.from('admin_roles').select('user_id').eq('role', 'owner')
  const ids = (roles || []).map((r) => r.user_id as string)
  if (!ids.length) return []
  const { data } = await db.from('profiles').select('email').in('id', ids).eq('is_admin', true)
  return [...new Set((data || []).map((p) => String(p.email || '').trim().toLowerCase()).filter(Boolean))]
}

/** How many active owners there are (never let the last one be removed or demoted). */
export async function ownerCount(db: SupabaseClient): Promise<number> {
  const { data: roles } = await db.from('admin_roles').select('user_id').eq('role', 'owner')
  const ids = (roles || []).map((r) => r.user_id as string)
  if (!ids.length) return 0
  const { count } = await db.from('profiles').select('id', { count: 'exact', head: true }).in('id', ids).eq('is_admin', true)
  return count || 0
}

/** Email every owner that the admin team changed (never blocks the change). */
export async function alertOwners(db: SupabaseClient, activity: string, ip: string | null) {
  const to = await ownerEmails(db)
  const site = (process.env.ADMIN_HOST ? `https://${process.env.ADMIN_HOST}` : '').trim()
  await Promise.all(to.map((email) => sendSecurityAlertEmail(email, {
    alertType: 'Admin team changed', activity, ipAddress: ip || undefined, timestamp: new Date().toUTCString(),
    actionTaken: 'If you did not expect this, sign in and check Admin team and the security log now.', supportUrl: site ? `${site}/admins` : '',
  }).catch(() => null)))
}
