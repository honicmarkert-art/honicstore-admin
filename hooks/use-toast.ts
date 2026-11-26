"use client"

/** Small toast store: toast({ title, description, variant }) and <Toaster /> shows them. */
import { useSyncExternalStore } from 'react'

export type Toast = { id: number; title?: string; description?: string; variant?: 'default' | 'destructive'; duration?: number }

let toasts: Toast[] = []
let seq = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function dismiss(id: number) {
  toasts = toasts.filter((t) => t.id !== id)
  emit()
}

export function toast(t: Omit<Toast, 'id'>) {
  const id = ++seq
  toasts = [{ ...t, id }, ...toasts].slice(0, 3)
  emit()
  setTimeout(() => dismiss(id), t.duration && t.duration > 0 ? t.duration : t.variant === 'destructive' ? 7000 : 4000)
  return { id, dismiss: () => dismiss(id) }
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
const empty: Toast[] = []

export function useToasts() {
  return useSyncExternalStore(subscribe, () => toasts, () => empty)
}

export function useToast() {
  return { toast, dismiss }
}
