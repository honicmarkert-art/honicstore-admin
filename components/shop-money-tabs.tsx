"use client"

/** Tabs for the Shop money section; staff see only Expenses (profit and stock are owner pages). */
import { SectionTabs } from '@/components/section-tabs'
import { useIsOwner } from '@/components/role'

export function ShopMoneyTabs() {
  const owner = useIsOwner()
  const tabs = [
    ...(owner ? [{ href: '/shop-money', label: 'Overview', exact: true }] : []),
    { href: '/shop-money/expenses', label: 'Expenses' },
    ...(owner ? [{ href: '/shop-money/stock', label: 'Stock' }] : []),
  ]
  return <SectionTabs tabs={tabs} label="Shop money" />
}
