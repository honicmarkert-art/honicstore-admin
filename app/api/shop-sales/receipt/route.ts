import { withAdmin, adminJson, adminError, readBody } from '@/lib/route'
import { z } from '@/lib/zod'
import { COUNTER_PAID, type CounterPaid } from '@/lib/shop-counter'
import { sendUtility, waPhone, whatsappEnabled } from '@/lib/whatsapp'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const Body = z.object({ no: z.number().int().positive(), phone: z.string().max(20) })

const money = (n: number) => `TSh ${Math.round(n).toLocaleString('en-US')}`
// WhatsApp refuses template values with new lines, tabs or more than 4 spaces in a row
const clean = (s: string) => s.replace(/[\r\n\t]+/g, ' ').replace(/ {2,}/g, ' ').trim()

/**
 * POST /api/shop-sales/receipt {no, phone} -> sends the receipt of shop sale S-no by WhatsApp (template
 * honic_counter_receipt). The sale is read from the database, so the message always matches what was sold.
 * The customer asked for it by giving their number, so no earlier opt-in is needed; none is recorded either.
 */
export const POST = withAdmin(async ({ db, request, audit }) => {
  const [b, err] = await readBody(request, Body)
  if (err) return err
  if (!whatsappEnabled()) return adminError('WhatsApp is not set up', 503)
  const phone = waPhone(b!.phone)
  if (!phone) return adminError('Type a Tanzanian number, like 0712 345 678')

  const { data: s, error } = await db.from('shop_sales')
    .select('sale_no, total, paid_via, created_at, voided_at, shop_sale_items(product_name, variant_name, quantity, price)')
    .eq('sale_no', b!.no).maybeSingle()
  if (error) return adminError('Could not load the sale', 500)
  if (!s) return adminError('Sale not found', 404)
  if (s.voided_at) return adminError('This sale was cancelled')

  const lines = (s.shop_sale_items as { product_name: string; variant_name: string | null; quantity: number; price: number }[])
    .map((i) => clean(`${i.quantity} × ${i.product_name}${i.variant_name ? ` (${i.variant_name})` : ''}: ${money(i.quantity * Number(i.price))}`))
  let items = ''
  for (const [k, l] of lines.entries()) { // keep the message short enough; say how many more
    const next = items ? `${items}; ${l}` : l
    if (next.length > 700) { items = `${items}; and ${lines.length - k} more`; break }
    items = next
  }
  const at = new Date(s.created_at).toLocaleString('en-GB', { timeZone: 'Africa/Dar_es_Salaam', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

  const r = await sendUtility('counter_receipt', phone, {
    params: [`S-${s.sale_no}`, at, items || '-', money(Number(s.total)), COUNTER_PAID[s.paid_via as CounterPaid] || String(s.paid_via)],
    ref: `S-${s.sale_no}`, requireConsent: false,
  })
  if (!r.ok) {
    const why = r.error || ''
    if (/template/i.test(why) && /(not exist|does not exist|not found|approved|paused|disabled)/i.test(why)) return adminError('The WhatsApp receipt is waiting for Meta to approve it. Use "Open WhatsApp" for now.', 503)
    return adminError(`WhatsApp did not send it: ${why.slice(0, 160)}`, 502)
  }
  await audit('SHOP_RECEIPT_SENT', { resourceType: 'shop_sale', resourceId: `S-${s.sale_no}` })
  return adminJson({ ok: true })
})
