/** Seller payout ledger, shared by Seller payouts and the Overview. See app/api/payouts/route.ts. */
import type { SupabaseClient } from '@supabase/supabase-js'
import { honicSellerIds } from '@/lib/honic'
import { decryptPayoutAccount } from '@/lib/payout-encryption'

type Item = { product_id: number; total_price: number; status: string; confirmed_order_id: string; product_name: string; quantity: number; seller_id: string | null; commission_rate: number | null }

export async function ledger(db: SupabaseClient, sellerId?: string) {
  const { data: done } = await db.from('confirmed_orders').select('id, order_number, status, updated_at, confirmed_at').in('status', ['delivered', 'picked_up'])
  const orders = new Map((done || []).map((o) => [o.id as string, o]))
  const items: Item[] = []
  const ids = [...orders.keys()]
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await db.from('confirmed_order_items').select('product_id, total_price, status, confirmed_order_id, product_name, quantity, seller_id, commission_rate').in('confirmed_order_id', ids.slice(i, i + 200))
    items.push(...((data || []) as Item[]).filter((x) => x.status !== 'cancelled'))
  }
  const pids = [...new Set(items.filter((x) => !x.seller_id).map((x) => x.product_id))]
  const owner = new Map<number, string>()
  for (let i = 0; i < pids.length; i += 300) {
    const { data } = await db.from('products').select('id, supplier_id').in('id', pids.slice(i, i + 300))
    for (const p of data || []) if (p.supplier_id) owner.set(p.id as number, p.supplier_id as string)
  }
  const sellerOf = (x: Item) => x.seller_id || owner.get(x.product_id) || null
  let q = db.from('profiles').select('id, company_name, full_name, phone, email, supplier_plan_id, is_admin').eq('is_supplier', true)
  if (sellerId) q = q.eq('id', sellerId)
  const [{ data: sellers }, { data: plans }, { data: paid }, { data: accounts }] = await Promise.all([
    q,
    db.from('supplier_plans').select('id, name, commission_rate'),
    sellerId ? db.from('supplier_payouts').select('*').eq('supplier_id', sellerId).order('paid_at', { ascending: false }) : db.from('supplier_payouts').select('supplier_id, amount, paid_at'),
    db.from('supplier_payout_accounts').select('supplier_id, account_type, account_name, account_number, bank_name, mobile_provider, mobile_number, is_default, is_verified'),
  ])
  const plan = new Map((plans || []).map((p) => [p.id as string, p]))
  // Honic's own seller accounts are the store itself: Honic never owes itself a payout
  const own = honicSellerIds()
  return { orders, items, sellerOf, sellers: (sellers || []).filter((s) => !s.is_admin && !own.includes(s.id)), plan, paid: paid || [], accounts: (accounts || []).map((a) => decryptPayoutAccount(a)) } // the shop stores account details encrypted
}

export type Ledger = Awaited<ReturnType<typeof ledger>>

/** One seller's earnings: each item at the rate it was sold under (current plan rate for older items). */
export function earnings(L: Ledger, s: Ledger['sellers'][number]) {
  const p = s.supplier_plan_id ? L.plan.get(s.supplier_plan_id) : null
  const currentRate = Number(p?.commission_rate ?? 0)
  const mine = L.items.filter((x) => L.sellerOf(x) === s.id)
  const gross = mine.reduce((sum, x) => sum + Number(x.total_price || 0), 0)
  const net = Math.round(mine.reduce((sum, x) => sum + Number(x.total_price || 0) * (1 - Number(x.commission_rate ?? currentRate) / 100), 0))
  const paid = L.paid.filter((x) => x.supplier_id === s.id).reduce((sum, x) => sum + Number(x.amount || 0), 0)
  return { p, currentRate, mine, gross, net, paid, due: net - paid }
}
