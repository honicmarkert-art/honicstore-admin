import { adminSupabase, clearAdminSeen } from '@/lib/session'
import { adminJson } from '@/lib/route'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** POST -> end the admin session (and clear the admin cookie). */
export async function POST() {
  const supabase = await adminSupabase()
  // only THIS admin session; the same person's shop sessions on other devices stay signed in
  await supabase.auth.signOut({ scope: 'local' }).catch(() => null)
  await clearAdminSeen()
  return adminJson({ ok: true })
}
