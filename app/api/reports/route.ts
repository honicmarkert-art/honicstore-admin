import { withAdmin, adminJson } from '@/lib/route'
import { monthlySummary } from '@/lib/reports'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** GET /api/reports?months=12 -> monthly money summary (owners only). */
export const GET = withAdmin(async ({ db, request }) => {
  const months = Math.min(36, Math.max(1, Number(request.nextUrl.searchParams.get('months')) || 12))
  return adminJson({ months: await monthlySummary(db, months) })
})
