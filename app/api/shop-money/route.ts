import { withAdmin, adminJson, adminError } from '@/lib/route'
import { shopMoney } from '@/lib/shop-money'
import { toCsv } from '@/lib/reports'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

/** GET /api/shop-money?months=12[&csv=1] -> the shop's cash flow and profit by month (owners only). */
export const GET = withAdmin(async ({ db, request }) => {
  const months = Math.min(36, Math.max(1, Number(request.nextUrl.searchParams.get('months')) || 12))
  try {
    const d = await shopMoney(db, months)
    if (request.nextUrl.searchParams.get('csv')) {
      const csv = toCsv(
        ['Month', 'Online orders', 'Shop sales', 'Shop cash', 'Shop mobile money', 'Shop bank', 'Money in', 'Money out', 'Net cash', 'Own products sold', 'Sellers products sold', 'Delivery charged less discounts', 'Commission', 'China shipping collected', 'Cost of goods sold', 'Refunds', 'Seller payouts', 'Stock bought and transport', 'Running expenses', 'Gross profit', 'Net profit'],
        d.months.map((m) => [m.month, m.orders, m.counterSales, m.counterCash, m.counterMobile, m.counterBank, m.cashIn, m.cashOut, m.netCash, m.ownSales, m.sellerSales, m.delivery, m.commission, m.freightCollected, m.cogs, m.refunds, m.payouts, m.stockBought, m.runningExpenses, m.grossProfit, m.netProfit]),
      )
      return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="honic-shop-money-${new Date().toISOString().slice(0, 10)}.csv"`, 'Cache-Control': 'no-store' } })
    }
    const { products, months: rows, totals, expensesByCategory, linesWithoutCost } = d
    return adminJson({ months: rows, totals, expensesByCategory, linesWithoutCost, topProducts: products.filter((p) => p.profit > 0).slice(0, 10), losingProducts: products.filter((p) => p.costKnown && p.profit < 0).reverse().slice(0, 10) })
  } catch (e) {
    return adminError(e instanceof Error ? e.message : 'Could not load shop money', 500)
  }
})
