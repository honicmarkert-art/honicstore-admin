import { withAdmin, adminError } from '@/lib/route'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const MAX_BYTES = 25 * 1024 * 1024
// shown inside the admin page; anything else (pdf, office files, html, svg...) is downloaded, never rendered
const INLINE = /^(image\/(jpeg|png|webp|gif)|audio\/[\w.+-]+|video\/(mp4|3gpp))$/i

/**
 * GET /api/inbox/media/[id] -> a photo / document / voice note a customer sent, fetched from Meta.
 * Only ids saved from incoming messages are served, so this can't be used to fetch arbitrary Meta objects.
 */
export const GET = withAdmin<{ id: string }>(async ({ db, params, request }) => {
  const id = String(params.id || '')
  if (!/^\d{5,30}$/.test(id)) return adminError('Not found', 404)
  const { data: row } = await db.from('whatsapp_messages').select('media_mime, media_name').eq('media_id', id).eq('direction', 'in').limit(1).maybeSingle()
  if (!row) return adminError('Not found', 404)
  const token = process.env.WHATSAPP_ACCESS_TOKEN
  if (!token) return adminError('WhatsApp is not set up.', 503)
  const version = process.env.WHATSAPP_API_VERSION || 'v21.0'

  const meta = await fetch(`https://graph.facebook.com/${version}/${id}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }).then((r) => r.json()).catch(() => null)
  const url = typeof meta?.url === 'string' ? meta.url : ''
  if (!/^https:\/\/[\w.-]+\.(fbsbx|facebook|whatsapp)\.(com|net)\//.test(url)) return adminError('This file is no longer available at WhatsApp (they keep media for about 30 days).', 410)
  const file = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }).catch(() => null)
  if (!file?.ok || !file.body) return adminError('Could not download the file from WhatsApp.', 502)
  if (Number(file.headers.get('content-length') || 0) > MAX_BYTES) return adminError('The file is too large to show here.', 413)

  const mime = String(row.media_mime || meta?.mime_type || file.headers.get('content-type') || 'application/octet-stream').split(';')[0].trim()
  const inline = INLINE.test(mime) && request.nextUrl.searchParams.get('download') !== '1'
  const name = String(row.media_name || `whatsapp-${id}`).replace(/[^\w.\- ]/g, '_').slice(0, 120)
  return new Response(file.body, {
    headers: {
      'Content-Type': inline ? mime : 'application/octet-stream',
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${name}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; media-src 'self'; sandbox",
      'X-Robots-Tag': 'noindex, nofollow',
    },
  })
})
