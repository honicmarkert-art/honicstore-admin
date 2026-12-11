import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { getAdminContext, ipAllowed } from '@/lib/session'
import { AdminShell } from '@/components/shell'
import { clientIp } from '@/lib/client-ip'
import { documentsPage, financePage, ownerOnlyPage } from '@/lib/roles'

/**
 * Server-side gate for every admin page: nothing is rendered unless the visitor is a signed-in,
 * active admin who passed two-step verification (and is on an allowed network, if set).
 */
export const dynamic = 'force-dynamic'

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const h = await headers()
  const ip = clientIp({ headers: h })
  if (!ipAllowed(ip)) redirect('/login?reason=network')
  const ctx = await getAdminContext()
  if (ctx.status === 'forbidden' || ctx.status === 'inactive') redirect('/login?reason=denied')
  if (ctx.status === 'signed_out' && ctx.reason) redirect(`/login?reason=${ctx.reason}`)
  if (ctx.status !== 'ok') {
    const path = h.get('x-admin-path') || ''
    const back = /^\/[a-z0-9/_-]{1,120}$/i.test(path) && !path.startsWith('/login') ? `?next=${encodeURIComponent(path)}` : ''
    redirect(`/login${back}`)
  }
  // staff never see owner-only pages (the APIs refuse them too)
  if (ctx.profile.role !== 'owner' && ownerOnlyPage(h.get('x-admin-path') || '')) redirect('/?denied=owner')
  // documents only for accounts an owner allowed
  if (!ctx.profile.documents && documentsPage(h.get('x-admin-path') || '')) redirect('/?denied=documents')
  // project finance overview and invoices only for accounts an owner allowed (Spending is open to all)
  if (!ctx.profile.finance && financePage(h.get('x-admin-path') || '')) redirect('/project-finance/spending')
  return <AdminShell name={ctx.profile.full_name || ''} email={ctx.profile.email || ''} role={ctx.profile.role} documents={ctx.profile.documents} finance={ctx.profile.finance}>{children}</AdminShell>
}
