import { withAdmin, adminJson, adminError } from '@/lib/route'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type P = { id: string }
const uuid = /^[0-9a-f-]{36}$/i

const DOCS = [
  ['business_tin_certificate_url', 'TIN certificate'],
  ['company_certificate_url', 'Company / business registration'],
  ['nida_card_front_url', 'NIDA card (front)'],
  ['nida_card_rear_url', 'NIDA card (back)'],
  ['self_picture_url', 'Photo of the seller'],
] as const

/** Stored values are old signed / public URLs or plain paths: find the bucket and file path inside. */
function locate(value: string): { bucket: string; path: string } | null {
  const m = value.match(/\/storage\/v1\/object\/(?:sign|public|authenticated)\/([a-z0-9_-]+)\/([^?#]+)/i)
  if (m) return { bucket: m[1], path: decodeURIComponent(m[2]) }
  if (!/^https?:/i.test(value) && /^[\w\-./ ]+$/.test(value) && !value.includes('..')) return { bucket: 'supplier-documents', path: value.replace(/^\/+/, '') }
  return null
}

/**
 * GET /api/sellers/[id]/documents -> the seller's verification documents as links that work for 5
 * minutes. The files stay in private storage; every view is written to the security log.
 */
export const GET = withAdmin<P>(async ({ db, params, audit }) => {
  if (!uuid.test(params.id)) return adminError('Not found', 404)
  const { data: s } = await db.from('profiles').select(`is_supplier, tin_or_nida, ${DOCS.map(([k]) => k).join(', ')}`).eq('id', params.id).maybeSingle()
  const row = s as Record<string, string | boolean | null> | null
  if (!row?.is_supplier) return adminError('Seller not found', 404)

  const documents = await Promise.all(DOCS.map(async ([key, label]) => {
    const raw = row[key]
    if (!raw || typeof raw !== 'string') return { key, label, url: null, missing: true }
    const where = locate(raw)
    if (!where) return { key, label, url: null, missing: false, error: 'Unknown file location' }
    const { data, error } = await db.storage.from(where.bucket).createSignedUrl(where.path, 300)
    return { key, label, url: error ? null : data?.signedUrl || null, missing: false, error: error ? 'File not found in storage' : undefined, type: /\.pdf$/i.test(where.path) ? 'pdf' : 'image' }
  }))
  await audit('SELLER_DOCUMENTS_VIEWED', { resourceType: 'profile', resourceId: params.id })
  return adminJson({ tinOrNida: row.tin_or_nida || null, documents })
})
