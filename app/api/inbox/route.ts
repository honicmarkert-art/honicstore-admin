import { withAdmin, adminJson, adminError } from '@/lib/route'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/inbox?q=&count=1 -> WhatsApp conversations, newest first (owner and staff).
 * count=1 returns only the number of unread messages (for the menu badge).
 */
export const GET = withAdmin(async ({ db, request }) => {
  const sp = request.nextUrl.searchParams
  if (sp.get('count')) {
    const { data, error } = await db.from('whatsapp_contacts').select('unread').gt('unread', 0).limit(1000)
    if (error) return adminError('Could not load the inbox', 500)
    return adminJson({ unread: (data || []).reduce((n, r) => n + (Number(r.unread) || 0), 0) })
  }
  const q = (sp.get('q') || '').trim().slice(0, 60)
  let query = db.from('whatsapp_contacts')
    .select('phone, name, last_message, last_message_at, unread, last_inbound_at')
    .not('last_message_at', 'is', null)
    .order('last_message_at', { ascending: false })
    .limit(150)
  if (q) {
    const digits = q.replace(/\D/g, '')
    const safe = q.replace(/[%_,()*\\]/g, ' ')
    query = query.or([`name.ilike.%${safe}%`, ...(digits.length >= 3 ? [`phone.ilike.%${digits.replace(/^0/, '')}%`] : [])].join(','))
  }
  const { data, error } = await query
  if (error) return adminError('Could not load the inbox', 500)
  return adminJson({ conversations: data || [] })
})
