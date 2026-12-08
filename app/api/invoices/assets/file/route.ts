import { withAdmin, adminError } from "@/lib/route"
import { PRIVATE_ASSETS_BUCKET, PRIVATE_ASSET_PATH } from "@/lib/private-assets"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" }

/** GET /api/invoices/assets/file?path=invoices/<owner>/<signature|stamp>/<file> -> the picture, for signed-in admins only */
export const GET = withAdmin(async ({ request, db }) => {
  const path = request.nextUrl.searchParams.get("path") || ""
  if (!PRIVATE_ASSET_PATH.test(path)) return adminError("Not found", 404)
  const type = TYPES[path.split(".").pop()!.toLowerCase()]
  if (!type) return adminError("Not found", 404)
  const { data, error } = await db.storage.from(PRIVATE_ASSETS_BUCKET).download(path)
  if (error || !data) return adminError("Not found", 404)
  return new Response(Buffer.from(await data.arrayBuffer()), {
    headers: { "Content-Type": type, "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline" },
  })
})
