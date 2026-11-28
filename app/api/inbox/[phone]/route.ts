import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'
import { sendTextIfWindowOpen, waPhone, whatsappEnabled } from '@/lib/whatsapp'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const WINDOW_MS = 23.5 * 3600_000 // WhatsApp allows free replies for 24 h after the customer's last message

/** GET /api/inbox/[phone] -> the conversation (marks it read), the customer's recent orders */
export const GET = withAdmin<{ phone: string }>(async ({ db, params }) => {
  const phone = waPhone(params.phone)
  if (!phone) return adminError('Invalid phone number', 400)
  const local = phone.slice(3)
  const [contact, messages, orders] = await Promise.all([
    db.from('whatsapp_contacts').select('phone, name, last_inbound_at, updates_opt_in, marketing_opt_in, opted_out_at, user_id').eq('phone', phone).maybeSingle(),
    db.from('whatsapp_messages')
      .select('id, direction, kind, template, body, media_type, media_id, media_mime, media_name, status, error, sent_by, created_at')
      .eq('phone', phone).neq('status', 'failed').order('created_at', { ascending: false }).limit(300),
    db.from('orders').select('id, order_number, status, payment_status, total_amount, created_at')
      .in('shipping_address->>phone', [`0${local}`, phone, `+${phone}`, local, `+255 ${local}`])
      .order('created_at', { ascending: false }).limit(5),
  ])
  if (messages.error) return adminError('Could not load the conversation', 500)
  // opened = read
  const now = new Date().toISOString()
  await db.from('whatsapp_messages').update({ read_at: now }).eq('phone', phone).eq('direction', 'in').is('read_at', null)
  await db.from('whatsapp_contacts').update({ unread: 0 }).eq('phone', phone)
  const last = contact.data?.last_inbound_at ? new Date(contact.data.last_inbound_at).getTime() : 0
  return adminJson({
    phone,
    contact: contact.data || null,
    messages: (messages.data || []).reverse(),
    orders: orders.data || [],
    windowOpen: Date.now() - last < WINDOW_MS,
    windowEndsAt: last ? new Date(last + WINDOW_MS).toISOString() : null,
    enabled: whatsappEnabled(),
  })
})

const Reply = z.object({ text: z.string().trim().min(1, 'Write a message').max(4000) })

/** POST /api/inbox/[phone] { text } -> free-text reply (only inside the 24 h window) */
export const POST = withAdmin<{ phone: string }>(async ({ params, request, user, audit }) => {
  const phone = waPhone(params.phone)
  if (!phone) return adminError('Invalid phone number', 400)
  const [body, error] = await readBody(request, Reply)
  if (error) return error
  if (!whatsappEnabled()) return adminError('WhatsApp is not set up.', 503)
  const r = await sendTextIfWindowOpen(phone, body!.text, { kind: 'reply', sentBy: user.id })
  if (!r.ok) {
    return adminError(r.error === 'outside the 24 h window'
      ? 'The 24-hour reply window is closed. WhatsApp only allows a free reply within 24 hours of the customer\'s last message; the customer has to write again first.'
      : `WhatsApp did not send it: ${r.error || 'unknown error'}`, r.error === 'outside the 24 h window' ? 409 : 502)
  }
  await audit('WHATSAPP_REPLY', { resourceType: 'whatsapp', resourceId: phone, length: body!.text.length })
  return adminJson({ ok: true })
})
