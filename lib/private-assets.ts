/**
 * Signatures and company stamps are private: they sit in a private storage bucket and the admin shows them
 * through /api/invoices/assets/file (signed-in admins only), so nobody outside can copy them to forge papers.
 * Logos and report photos stay in the public invoice-assets bucket.
 */
export const PRIVATE_ASSETS_BUCKET = process.env.SUPABASE_PRIVATE_ASSETS_BUCKET || 'invoice-private'
export const PRIVATE_ASSET_KINDS = new Set(['signature', 'stamp'])
/** invoices/<owner>/<signature|stamp>/<file> */
export const PRIVATE_ASSET_PATH = /^invoices\/[A-Za-z0-9_-]{1,64}\/(signature|stamp)\/[A-Za-z0-9._-]{1,120}$/
export const privateAssetUrl = (path: string) => `/api/invoices/assets/file?path=${encodeURIComponent(path)}`

/** old public links to a signature/stamp (saved documents, browser memory) -> the admin-only link; anything else unchanged */
export function toPrivateAssetUrl(url: string): string {
  const m = String(url || '').match(/\/storage\/v1\/object\/public\/invoice-assets\/(invoices\/[^?#]+)/)
  return m && PRIVATE_ASSET_PATH.test(m[1]) ? privateAssetUrl(m[1]) : url
}
