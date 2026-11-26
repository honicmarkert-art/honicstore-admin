"use client"

import { X } from 'lucide-react'
import { dismiss, useToasts } from '@/hooks/use-toast'

export function Toaster() {
  const list = useToasts()
  if (!list.length) return null
  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-4 z-[80] flex flex-col items-end gap-2 sm:left-auto sm:w-96" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} role="status" className={`pointer-events-auto w-full rounded-xl border px-4 py-3 shadow-lg ${t.variant === 'destructive' ? 'border-red-200 bg-red-50 text-red-900' : 'border-slate-200 bg-white text-slate-900'}`}>
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              {t.title && <p className="text-sm font-semibold">{t.title}</p>}
              {t.description && <p className="mt-0.5 text-sm opacity-80">{t.description}</p>}
            </div>
            <button type="button" onClick={() => dismiss(t.id)} className="rounded p-0.5 opacity-60 hover:opacity-100" aria-label="Close"><X className="h-4 w-4" /></button>
          </div>
        </div>
      ))}
    </div>
  )
}
