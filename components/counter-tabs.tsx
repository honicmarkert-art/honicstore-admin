"use client"

/** Tabs of the Shop counter section: selling, costs and profit. Staff see selling and expenses only. */
import { SectionTabs } from '@/components/section-tabs'
import { useIsOwner } from '@/components/role'

const TABS = [
  { href: '/counter', label: 'Sell', exact: true },
  { href: '/counter/sales', label: 'Sales & cash', owner: true },
  { href: '/shop-money/costs', label: 'Product costs', owner: true },
  { href: '/shop-money/expenses', label: 'Expenses' },
  { href: '/shop-money', label: 'Growth & profit', exact: true, owner: true },
  { href: '/shop-money/stock', label: 'Stock', owner: true },
]

export function CounterTabs() {
  const owner = useIsOwner()
  return <SectionTabs tabs={TABS.filter((t) => owner || !t.owner)} label="Shop counter" />
}
