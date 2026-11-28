/**
 * Marketplace-style offer email (banner, product grid, buy buttons), built from what the admin types
 * plus products picked from the catalogue. Email-safe HTML: tables and inline styles only, no scripts,
 * every typed value escaped. Prices and "was" prices come from the products table, never typed in.
 */
import { z } from '@/lib/zod'

const SITE = () => (process.env.NEXT_PUBLIC_SITE_URL || 'https://honiccompanystore.com').replace(/\/$/, '')
const WHATSAPP = () => (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || '255786957939').replace(/\D/g, '')

const https = z.string().trim().url().refine((u) => u.startsWith('https://'), 'Links must start with https://')
export const OfferFields = z.object({
  design: z.literal('offer'),
  subject: z.string().trim().min(3).max(120),
  preheader: z.string().trim().max(160).default(''),
  badge: z.string().trim().max(24).default(''),
  headline: z.string().trim().min(3).max(70),
  highlight: z.string().trim().max(70).default(''),
  subtitle: z.string().trim().max(220).default(''),
  ctaLabel: z.string().trim().min(2).max(40),
  ctaUrl: https,
  theme: z.enum(['red', 'orange', 'dark', 'green', 'blue']).default('red'),
  tiles: z.enum(['shop', 'china', 'none']).default('shop'),
  productsTitle: z.string().trim().max(60).default(''),
  productIds: z.array(z.number().int().positive()).max(8).default([]),
  note: z.string().trim().max(1200).default(''),
})
export type Offer = z.infer<typeof OfferFields>
export type OfferProduct = { id: number; name: string; price: number; was: number; image: string; china: boolean; slug: string | null; inStock: boolean }

const THEMES: Record<Offer['theme'], { bg: string; grad: string; soft: string; accent: string; accentInk: string }> = {
  red: { bg: '#c8102e', grad: 'linear-gradient(135deg,#e11d48 0%,#c8102e 55%,#9f1239 100%)', soft: '#ffe4e6', accent: '#ffd400', accentInk: '#111827' },
  orange: { bg: '#ea580c', grad: 'linear-gradient(135deg,#fb923c 0%,#ea580c 55%,#c2410c 100%)', soft: '#ffedd5', accent: '#ffffff', accentInk: '#9a3412' },
  dark: { bg: '#111827', grad: 'linear-gradient(135deg,#1f2937 0%,#111827 60%,#030712 100%)', soft: '#d1d5db', accent: '#f97316', accentInk: '#ffffff' },
  green: { bg: '#047857', grad: 'linear-gradient(135deg,#10b981 0%,#047857 60%,#064e3b 100%)', soft: '#d1fae5', accent: '#ffd400', accentInk: '#111827' },
  blue: { bg: '#1d4ed8', grad: 'linear-gradient(135deg,#3b82f6 0%,#1d4ed8 60%,#1e3a8a 100%)', soft: '#dbeafe', accent: '#ffd400', accentInk: '#111827' },
}
const RED = '#c8102e', ORANGE = '#f97316', INK = '#111827', MUTED = '#6b7280', LINE = '#ececec', BG = '#f4f4f5'
const FONT = 'Arial,Helvetica,sans-serif'

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))
const safe = (u: string) => (/^https:\/\//i.test(u) ? esc(u) : '#')
const tsh = (n: number) => `TSh ${Math.round(Number(n) || 0).toLocaleString('en-US')}`
const tag = (u: string, campaign: string) => {
  try {
    const url = new URL(u)
    if (url.hostname.endsWith('honiccompanystore.com')) {
      url.searchParams.set('utm_source', 'email'); url.searchParams.set('utm_medium', 'offer'); url.searchParams.set('utm_campaign', campaign)
    }
    return url.toString()
  } catch { return u }
}
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'offer'

export const productUrl = (p: OfferProduct) => `${SITE()}${p.china ? `/buy-from-china/${p.id}` : `/products/${p.id}${p.slug ? `-${p.slug}` : ''}`}`

function card(p: OfferProduct, campaign: string) {
  const url = tag(productUrl(p), campaign)
  const was = p.was > p.price ? p.was : 0
  const off = was ? Math.round((1 - p.price / was) * 100) : 0
  const chip = p.china
    ? `<span style="display:inline-block;background:#fff4e5;color:#b45309;font:700 11px ${FONT};padding:2px 7px;border-radius:999px">✈ Kutoka China</span>`
    : `<span style="display:inline-block;background:#ecfdf5;color:#047857;font:700 11px ${FONT};padding:2px 7px;border-radius:999px">${p.inStock ? '✓ Ipo Tanzania' : 'Haipo kwa sasa'}</span>`
  return `<td width="50%" valign="top" style="padding:6px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff;border-radius:14px;border:1px solid ${LINE}">
    <tr><td style="padding:0;background:#ffffff;border-radius:14px 14px 0 0"><a href="${safe(url)}" style="text-decoration:none"><img src="${safe(p.image)}" width="270" alt="${esc(p.name)}" style="display:block;width:100%;max-width:270px;height:auto;border:0;margin:0 auto;border-radius:14px 14px 0 0"></a></td></tr>
    <tr><td style="padding:10px 12px 12px">
      ${off >= 1 ? `<span style="display:inline-block;background:${RED};color:#ffffff;font:700 11px ${FONT};padding:2px 7px;border-radius:999px">-${off}%</span> ` : ''}${chip}
      <a href="${safe(url)}" style="display:block;margin:8px 0 6px;font:600 13px/18px ${FONT};color:${INK};text-decoration:none;height:36px;overflow:hidden">${esc(p.name)}</a>
      <span style="font:800 18px ${FONT};color:${RED};white-space:nowrap">${tsh(p.price)}</span>${was ? ` <span style="font:12px ${FONT};color:${MUTED};text-decoration:line-through;white-space:nowrap">${tsh(was)}</span>` : ''}
      ${p.china ? `<div style="font:11px ${FONT};color:${MUTED};margin-top:2px">+ usafiri, unaonyeshwa kabla ya kulipa</div>` : ''}
      <a href="${safe(url)}" style="display:block;margin-top:10px;background:${ORANGE};color:#ffffff;text-align:center;font:700 13px ${FONT};padding:10px 0;border-radius:999px;text-decoration:none">Nunua · Buy</a>
    </td></tr>
  </table>
</td>`
}

const tile = (icon: string, top: string, sub: string) => `<td width="33%" align="center" valign="top" style="padding:12px 6px">
  <div style="font-size:24px;line-height:28px">${icon}</div>
  <div style="font:800 13px ${FONT};color:${INK};margin-top:4px">${top}</div>
  <div style="font:12px ${FONT};color:${MUTED};margin-top:2px">${sub}</div></td>`
const TILES: Record<Offer['tiles'], string> = {
  shop: tile('📱', 'Lipa kwa simu', 'M-Pesa · Airtel · Mixx · HaloPesa') + tile('🚚', 'Tunafikisha', 'Mikoa yote Tanzania') + tile('💬', 'Msaada', 'WhatsApp na email'),
  china: tile('✈️', 'Ndege · Air', '7–14 days · from $15/kg') + tile('🚢', 'Meli · Sea', '45–60 days · from $450/CBM') + tile('📱', 'Lipa kwa simu', 'M-Pesa · Airtel · Mixx · HaloPesa'),
  none: '',
}

/** Full email. `footnote` is the unsubscribe line (trusted HTML from email-consent), or a preview note. */
export function renderOffer(o: Offer, products: OfferProduct[], footnote: { html: string; text: string }) {
  const t = THEMES[o.theme]
  const campaign = slugify(o.subject)
  const site = SITE()
  const cta = tag(o.ctaUrl, campaign)
  const rows: string[] = []
  for (let i = 0; i < products.length; i += 2) rows.push(`<tr>${card(products[i], campaign)}${products[i + 1] ? card(products[i + 1], campaign) : '<td width="50%"></td>'}</tr>`)
  const paragraphs = o.note ? o.note.split(/\n\s*\n/).map((p) => `<p style="margin:0 0 10px;font:14px/22px ${FONT};color:#374151">${esc(p).replace(/\n/g, '<br>')}</p>`).join('') : ''
  const wa = WHATSAPP()

  const html = `<!DOCTYPE html><html lang="sw"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">
<title>${esc(o.subject)}</title>
<style>@media (max-width:480px){.hero-h{font-size:30px!important;line-height:34px!important}.pad{padding-left:16px!important;padding-right:16px!important}}</style></head>
<body style="margin:0;padding:0;background:${BG}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(o.preheader || o.subtitle || o.headline)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${BG}"><tr><td align="center" style="padding:16px 8px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px">
  <tr><td style="padding:4px 4px 12px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
      <td><a href="${safe(tag(site, campaign))}" style="text-decoration:none"><img src="${safe(`${site}/email/honic-logo.png`)}" width="132" height="63" alt="Honic Store" style="display:block;border:0;width:132px;height:auto;border-radius:10px;background:#ffffff"></a></td>
      <td align="right"><a href="${safe(tag(`${site}/products`, campaign))}" style="font:700 12px ${FONT};color:${INK};text-decoration:none;border:1px solid #d4d4d8;border-radius:999px;padding:6px 12px;background:#fff">Marketplace</a>&nbsp;<a href="${safe(tag(`${site}/buy-from-china`, campaign))}" style="font:700 12px ${FONT};color:${RED};text-decoration:none;border:1px solid #f3c1c9;border-radius:999px;padding:6px 12px;background:#fff">✈ China</a></td>
    </tr></table>
  </td></tr>
  <tr><td bgcolor="${t.bg}" class="pad" style="background:${t.bg};background-image:${t.grad};border-radius:20px;padding:34px 28px 30px;text-align:left">
    ${o.badge ? `<span style="display:inline-block;background:${t.accent};color:${t.accentInk};font:900 11px ${FONT};letter-spacing:.08em;padding:5px 10px;border-radius:999px">${esc(o.badge.toUpperCase())}</span>` : ''}
    <h1 class="hero-h" style="margin:14px 0 6px;font:900 38px/42px ${FONT};color:#ffffff">${esc(o.headline)}${o.highlight ? `<br><span style="color:${t.accent === '#ffffff' ? '#ffffff' : t.accent}">${esc(o.highlight)}</span>` : ''}</h1>
    ${o.subtitle ? `<p style="margin:0 0 20px;font:16px/23px ${FONT};color:${t.soft}">${esc(o.subtitle)}</p>` : '<div style="height:12px"></div>'}
    <a href="${safe(cta)}" style="display:inline-block;background:${t.accent};color:${t.accentInk};font:900 16px ${FONT};padding:14px 26px;border-radius:999px;text-decoration:none">${esc(o.ctaLabel)} →</a>
  </td></tr>
  ${TILES[o.tiles] ? `<tr><td style="padding:12px 0 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff;border-radius:16px;border:1px solid ${LINE}"><tr>${TILES[o.tiles]}</tr></table></td></tr>` : ''}
  ${paragraphs ? `<tr><td style="padding:16px 6px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff;border-radius:16px;border:1px solid ${LINE}"><tr><td style="padding:18px 20px">${paragraphs}</td></tr></table></td></tr>` : ''}
  ${products.length ? `<tr><td style="padding:22px 6px 6px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
      <td style="font:900 20px ${FONT};color:${INK}">🔥 ${esc(o.productsTitle || 'Bidhaa maarufu · Popular picks')}</td>
      <td align="right"><a href="${safe(cta)}" style="font:700 13px ${FONT};color:${ORANGE};text-decoration:none;white-space:nowrap">Ona zote →</a></td>
    </tr></table></td></tr>
  <tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows.join('')}</table></td></tr>` : ''}
  <tr><td align="center" style="padding:24px 6px 8px">
    <a href="${safe(cta)}" style="display:inline-block;background:${INK};color:#ffffff;font:900 16px ${FONT};padding:15px 34px;border-radius:999px;text-decoration:none">${esc(o.ctaLabel)}</a>
    <div style="font:13px ${FONT};color:${MUTED};margin-top:12px">Maswali? Tuandikie WhatsApp <a href="https://wa.me/${wa}" style="color:#059669;font-weight:700;text-decoration:none">+${wa.slice(0, 3)} ${wa.slice(3, 6)} ${wa.slice(6, 9)} ${wa.slice(9)}</a></div>
  </td></tr>
  <tr><td align="center" style="padding:18px 16px 8px;font:12px/18px ${FONT};color:${MUTED}">
    Honic Company Store · Dar es Salaam, Tanzania · <a href="${safe(tag(site, campaign))}" style="color:${MUTED}">honiccompanystore.com</a><br>${footnote.html}
  </td></tr>
</table></td></tr></table></body></html>`

  const text = [
    [o.headline, o.highlight].filter(Boolean).join(' '),
    o.subtitle,
    o.note,
    products.map((p) => `${p.name}: ${tsh(p.price)}${p.was > p.price ? ` (was ${tsh(p.was)})` : ''} ${productUrl(p)}`).join('\n'),
    `${o.ctaLabel}: ${o.ctaUrl}`,
    `WhatsApp: +${wa}`,
    footnote.text,
  ].filter(Boolean).join('\n\n')
  return { subject: o.subject, html, text }
}

/** Load the picked products (in the order picked); unknown or hidden ids are dropped. */
export async function loadOfferProducts(db: { from: (t: string) => any }, ids: number[]): Promise<OfferProduct[]> { // eslint-disable-line @typescript-eslint/no-explicit-any -- supabase client
  if (!ids.length) return []
  const { data } = await db.from('products').select('id, name, slug, price, original_price, image, import_china, in_stock, stock_quantity').in('id', ids)
  const rows = (data || []) as { id: number; name: string; slug: string | null; price: number; original_price: number | null; image: string | null; import_china: boolean | null; in_stock: boolean | null; stock_quantity: number | null }[]
  const byId = new Map(rows.map((r) => [Number(r.id), r]))
  return ids.map((id) => byId.get(id)).filter((r): r is NonNullable<typeof r> => !!r && Number(r.price) > 0 && /^https:\/\//.test(String(r.image || ''))).map((r) => ({
    id: Number(r.id), name: String(r.name), slug: r.slug, price: Number(r.price), was: Number(r.original_price) || 0, image: String(r.image),
    china: !!r.import_china, inStock: r.import_china ? true : r.in_stock !== false && (r.stock_quantity == null || Number(r.stock_quantity) > 0),
  }))
}
