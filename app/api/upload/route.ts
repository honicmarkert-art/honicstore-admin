import { randomBytes } from 'crypto'
import sharp from 'sharp'
import { withAdmin, adminJson, adminError } from '@/lib/route'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * POST /api/upload (multipart: file, folder=products|ads|categories|receipts) -> { url, kb }
 * Images only (JPEG, PNG, WebP, GIF) up to 10 MB, checked by the file's real bytes (not its name).
 * SVG is refused (it can carry scripts). Every picture is turned the right way up, shrunk to fit the
 * folder's size, saved as WebP and stripped of hidden data (camera, GPS location), so a phone photo
 * of several MB is stored as a couple of hundred KB.
 */
const SIGS: { type: string; ext: string; test: (b: Uint8Array) => boolean }[] = [
  { type: 'image/jpeg', ext: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { type: 'image/png', ext: 'png', test: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { type: 'image/gif', ext: 'gif', test: (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 },
  { type: 'image/webp', ext: 'webp', test: (b) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 },
]
const MAX_INPUT = 10 * 1024 * 1024
/** longest side in pixels per folder (product photos are shown at most ~1200 px wide in the shop) */
const MAX_SIDE: Record<string, number> = { products: 1600, ads: 2000, categories: 800, receipts: 1600 }

export const POST = withAdmin(async ({ db, request, audit }) => {
  const form = await request.formData().catch(() => null)
  const file = form?.get('file')
  const folder = String(form?.get('folder') || 'products')
  if (!['products', 'ads', 'categories', 'receipts'].includes(folder)) return adminError('Unknown folder')
  if (!(file instanceof File)) return adminError('Choose an image')
  if (file.size > MAX_INPUT) return adminError('Image is larger than 10 MB')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const kind = SIGS.find((s) => s.test(bytes))
  if (!kind) return adminError('Only JPEG, PNG, WebP or GIF images')

  let out: Buffer
  let width = 0
  try {
    const side = MAX_SIDE[folder]
    const img = sharp(bytes, { animated: false, limitInputPixels: 60_000_000 }).rotate() // EXIF orientation, then metadata is dropped
    const meta = await img.metadata()
    if ((meta.width || 0) < 200 || (meta.height || 0) < 200) return adminError('The picture is too small (at least 200 × 200 pixels).')
    out = await img.resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true }).webp({ quality: 80, effort: 4 }).toBuffer()
    width = Math.min(meta.width || 0, side)
  } catch {
    return adminError('This picture could not be read. Try another file.')
  }

  const path = `admin/${folder}/${new Date().toISOString().slice(0, 7)}/${randomBytes(12).toString('hex')}.webp`
  const { error } = await db.storage.from('product-images').upload(path, out, { contentType: 'image/webp', cacheControl: '31536000', upsert: false })
  if (error) return adminError('Upload failed. Please try again.', 500)
  const { data } = db.storage.from('product-images').getPublicUrl(path)
  const kb = Math.round(out.length / 1024)
  await audit('IMAGE_UPLOADED', { resourceType: 'storage', resourceId: path, originalKb: Math.round(bytes.length / 1024), storedKb: kb, width })
  return adminJson({ url: data.publicUrl, kb })
})
