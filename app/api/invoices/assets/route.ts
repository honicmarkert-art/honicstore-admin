import { withAdmin, adminJson, adminError } from "@/lib/route"
import { PRIVATE_ASSETS_BUCKET, PRIVATE_ASSET_KINDS, privateAssetUrl } from "@/lib/private-assets"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

/**
 * POST /api/invoices/assets { kind, filename, dataUrl } -> URL of a document picture (logo, stamp, signature,
 * photos in a report). Signatures and stamps go to the private bucket and come back as an admin-only link. Only real PNG / JPEG / WebP / GIF images up to 5 MB
 * are accepted: the bucket is public, so nothing that a browser could run (HTML, SVG) may go in.
 */
const BUCKET = process.env.SUPABASE_INVOICE_ASSETS_BUCKET || "invoice-assets"
const MAX_BYTES = 5 * 1024 * 1024
const TYPES: Record<string, { ext: string; magic: (b: Buffer) => boolean }> = {
  "image/png": { ext: "png", magic: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  "image/jpeg": { ext: "jpg", magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  "image/webp": { ext: "webp", magic: (b) => b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP" },
  "image/gif": { ext: "gif", magic: (b) => b.subarray(0, 4).toString("ascii") === "GIF8" },
}

export const POST = withAdmin(async ({ request, user, db, audit }) => {
  const body = await request.json().catch(() => null)
  const kind = String(body?.kind || "asset").toLowerCase()
  if (!/^[a-z0-9_-]{1,40}$/.test(kind)) return adminError("Invalid picture type")
  const m = String(body?.dataUrl || "").match(/^data:([a-z/+.-]+);base64,([A-Za-z0-9+/=]+)$/)
  if (!m) return adminError("Invalid image")
  const type = TYPES[m[1]]
  if (!type) return adminError("Use a PNG, JPEG, WebP or GIF picture")
  const buffer = Buffer.from(m[2], "base64")
  if (!buffer.length || buffer.length > MAX_BYTES) return adminError("Pictures must be under 5 MB")
  if (!type.magic(buffer)) return adminError("That file is not the picture type it says it is")

  const path = `invoices/${user.id}/${kind}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${type.ext}`
  const isPrivate = PRIVATE_ASSET_KINDS.has(kind)
  const bucket = isPrivate ? PRIVATE_ASSETS_BUCKET : BUCKET
  const upload = await db.storage.from(bucket).upload(path, buffer, { contentType: m[1], upsert: false, cacheControl: "31536000" })
  if (upload.error) return adminError("Upload failed", 500)
  await audit("DOCUMENT_ASSET_UPLOADED", { resourceType: "invoice_asset", resourceId: path, kind, bytes: buffer.length, private: isPrivate })
  return adminJson({ success: true, bucket, path, url: isPrivate ? privateAssetUrl(path) : db.storage.from(bucket).getPublicUrl(path).data.publicUrl })
})
