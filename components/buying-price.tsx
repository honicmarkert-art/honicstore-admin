"use client"

import { useState } from 'react'
import { input } from '@/components/kit'

/** Buying price typed straight into a list (owners). Saves when you leave the box or press Enter (Enter also moves to the next product). */
export function BuyingPrice({ p, onSave }: { p: { name: string; buying: number | null; estimated: boolean }; onSave: (buying: number | null) => Promise<void> }) {
  const [text, setText] = useState<string | null>(null) // null = not being edited
  const value = text ?? (p.buying == null ? '' : String(Math.round(p.buying)))
  const commit = () => {
    if (text == null) return
    const n = text === '' ? null : Number(text)
    setText(null)
    if (n !== (p.buying == null ? null : Math.round(p.buying)) || (p.estimated && n != null)) onSave(n)
  }
  return (
    <>
      <input inputMode="numeric" data-buying value={value ? Number(value).toLocaleString('en-US') : value} placeholder="Add" aria-label={`Buying price of ${p.name}`}
        onChange={(e) => setText(e.target.value.replace(/\D/g, '').slice(0, 9))} onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setText(null)
          if (e.key !== 'Enter') return
          const all = [...document.querySelectorAll<HTMLInputElement>('[data-buying]')].filter((x) => x.offsetParent) // not the hidden phone / computer copy
          const next = all[all.indexOf(e.currentTarget) + 1]
          if (next) { next.focus(); next.select() } else e.currentTarget.blur()
        }}
        className={`${input} !px-2.5 !py-1.5 text-right font-semibold tabular-nums ${p.buying == null ? 'border-orange-300 bg-orange-50' : ''}`} />
      {p.estimated && <span className="block text-right text-[11px] text-orange-700">Estimate, check it</span>}
    </>
  )
}
