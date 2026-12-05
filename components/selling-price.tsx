"use client"

/**
 * Selling price typed straight in the products list. Enter saves and jumps to the next product.
 * With a buying price (owners), shows the profit as a share of the selling price; under 45% in red.
 */
import { useState } from 'react'
import { input } from '@/components/kit'

export const MIN_PROFIT = 45

export function SellingPrice({ p, buying, onSave }: { p: { name: string; price: number }; buying?: number | null; onSave: (price: number) => Promise<void> }) {
  const [text, setText] = useState<string | null>(null) // null = not being edited
  const value = text ?? String(Math.round(p.price))
  const commit = () => {
    if (text == null) return
    const n = Number(text)
    setText(null)
    if (n > 0 && n !== Math.round(p.price)) onSave(n)
  }
  const shown = Number(value) || p.price
  const profit = buying != null && buying > 0 && shown > 0 ? Math.round(((shown - buying) / shown) * 100) : null
  return (
    <>
      <input inputMode="numeric" data-selling value={value ? Number(value).toLocaleString('en-US') : value} aria-label={`Selling price of ${p.name}`}
        onChange={(e) => setText(e.target.value.replace(/\D/g, '').slice(0, 10))} onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setText(null)
          if (e.key !== 'Enter') return
          const all = [...document.querySelectorAll<HTMLInputElement>('[data-selling]')].filter((x) => x.offsetParent) // not the hidden phone / computer copy
          const next = all[all.indexOf(e.currentTarget) + 1]
          if (next) { next.focus(); next.select() } else e.currentTarget.blur()
        }}
        className={`${input} !px-2.5 !py-1.5 text-right font-bold tabular-nums`} />
      {profit != null && (
        <span className={`block text-right text-[11px] font-semibold ${profit < MIN_PROFIT ? 'text-red-600' : 'text-emerald-700'}`}>{profit}% profit</span>
      )}
    </>
  )
}
