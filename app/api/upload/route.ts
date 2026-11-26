import { randomBytes } from 'crypto'
import { withAdmin, adminJson, adminError } from '@/lib/route'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * POST /api/upload (multipart: file, folder=products|ads|categories) -> { url }
 * Images only (JPEG, PNG, WebP, GIF), max 5 MB, checked by the file's real bytes (not its name).
 * SVG is refused (it can carry scripts).
 */
const SIGS: { type: string; ext: string; test: (b: Uint8Array) => boolean }[] = [
  { type: 'image/jpeg', ext: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { type: 'image/png', ext: 'png', test: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { type: 'image/gif', ext: 'gif', test: (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 },
  { type: 'image/webp', ext: 'webp', test: (b) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 },
]

export const POST = withAdmin(async ({ db, request, audit }) => {
  const form = await request.formData().catch(() => null)
  const file = form?.get('file')
  const folder = String(form?.get('folder') || 'products')
  if (!['products', 'ads', 'categories'].includes(folder)) return adminError('Unknown folder')
  if (!(file instanceof File)) return adminError('Choose an image')
  if (file.size > 5 * 1024 * 1024) return adminError('Image is larger than 5 MB')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const kind = SIGS.find((s) => s.test(bytes))
  if (!kind) return adminError('Only JPEG, PNG, WebP or GIF images')
  const path = `admin/${folder}/${new Date().toISOString().slice(0, 7)}/${randomBytes(12).toString('hex')}.${kind.ext}`
  const { error } = await db.storage.from('product-images').upload(path, bytes, { contentType: kind.type, cacheControl: '31536000', upsert: false })
  if (error) return adminError('Upload failed. Please try again.', 500)
  const { data } = db.storage.from('product-images').getPublicUrl(path)
  await audit('IMAGE_UPLOADED', { resourceType: 'storage', resourceId: path })
  return adminJson({ url: data.publicUrl })
})
