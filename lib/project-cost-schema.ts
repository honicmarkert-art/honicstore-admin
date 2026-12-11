/** What a project cost line may contain (shared by project costs and general "Other" costs). */
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from '@/lib/zod'
import { COST_KINDS, PAID_VIA } from '@/lib/projects'

export const CostInput = z.object({
  kind: z.enum(COST_KINDS),
  amount: z.number().positive('Enter the amount').max(10_000_000_000),
  spent_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick the date'),
  note: z.string().trim().max(300).default(''),
  supplier: z.string().trim().max(160).default(''),
  paid_via: z.enum(PAID_VIA).nullable().optional(),
  /** a receipt photo uploaded through /api/upload (folder receipts) */
  receipt_url: z.string().trim().max(500).regex(/^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/product-images\/admin\/receipts\//, 'Upload the receipt again').nullable().optional(),
  /** who was paid (needed for "People paid") */
  payee: z.string().trim().max(160).default(''),
}).refine((c) => c.kind !== 'people' || c.payee.length > 0, { message: 'Enter who was paid', path: ['payee'] })

/** name shown for the account that recorded a cost: full name, else the e-mail */
export async function accountNames(db: SupabaseClient, ids: (string | null | undefined)[]) {
  const want = [...new Set(ids.filter((x): x is string => !!x))]
  const names = new Map<string, string>()
  for (let i = 0; i < want.length; i += 200) {
    const { data } = await db.from('profiles').select('id, full_name, email').in('id', want.slice(i, i + 200))
    for (const p of (data || []) as { id: string; full_name: string | null; email: string | null }[]) names.set(p.id, (p.full_name || '').trim() || p.email || 'Unknown account')
  }
  return names
}
