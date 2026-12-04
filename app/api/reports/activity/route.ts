import { withAdmin, adminJson, adminError } from '@/lib/route'
import { activity, type Span } from '@/lib/activity'
import { toCsv } from '@/lib/reports'
import { tzDay } from '@/lib/shop-counter'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

const KIND = { sold: 'Sold', bought: 'Bought', expense: 'Expense', other: 'Other', stock: 'Stock corrected' }

/** GET /api/reports/activity?by=day|week|month|year&date=YYYY-MM-DD[&product=ID][&csv=1] -> everything bought, sold and spent (owners only). */
export const GET = withAdmin(async ({ db, request, audit }) => {
  const sp = request.nextUrl.searchParams
  const by = (['day', 'week', 'month', 'year'].includes(sp.get('by') || '') ? sp.get('by') : 'day') as Span
  const asked = sp.get('date') || ''
  const date = /^20\d{2}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(Date.parse(asked)) ? asked : tzDay()
  const product = /^\d+$/.test(sp.get('product') || '') ? Number(sp.get('product')) : null
  try {
    const d = await activity(db, by, date, product)
    if (sp.get('csv')) {
      const csv = toCsv(
        ['Date', 'Time', 'What', 'Item', 'Reference', 'Pieces', 'Money in (TSh)', 'Money out (TSh)', 'Profit (TSh)'],
        d.log.map((r) => [tzDay(r.at), new Date(new Date(r.at).getTime() + 3 * 3600_000).toISOString().slice(11, 16), KIND[r.kind], r.what, r.ref, r.qty, r.money > 0 ? Math.round(r.money) : null, r.money < 0 ? Math.round(-r.money) : null, r.profit == null ? null : Math.round(r.profit)]),
      )
      await audit('DATA_EXPORTED', { resourceType: 'export', type: 'activity', by, date })
      return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="honic-${by}-${date}.csv"`, 'Cache-Control': 'no-store' } })
    }
    let info = null
    if (product) {
      const [{ data: p }, { data: c }] = await Promise.all([
        db.from('products').select('id, name, stock_quantity').eq('id', product).maybeSingle(),
        db.from('product_costs').select('buying, estimated').eq('product_id', product).maybeSingle(),
      ])
      if (!p) return adminError('Product not found', 404)
      info = { id: p.id, name: p.name, stock: Math.max(0, Number(p.stock_quantity) || 0), buying: c?.buying ?? null, estimated: !!c?.estimated }
    }
    return adminJson({ ...d, log: d.log.slice(0, 3000), more: d.log.length > 3000, product: info })
  } catch (e) {
    console.error('[activity report]', e instanceof Error ? e.message : e)
    return adminError('Could not load the report', 500)
  }
})
