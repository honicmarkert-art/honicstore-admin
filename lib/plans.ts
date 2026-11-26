import { z } from '@/lib/zod'

/** Seller plan as edited in the admin (supplier_plans + supplier_plan_features). */
export const PlanFeature = z.object({
  feature_name: z.string().trim().min(1, 'Name each feature').max(120),
  feature_description: z.string().trim().max(300).optional().nullable(),
  is_included: z.boolean().default(true),
})

export const PlanInput = z.object({
  name: z.string().trim().min(1, 'Enter a plan name').max(100),
  slug: z.string().trim().min(1).max(60).regex(/^[a-z0-9-]+$/, 'Use lowercase letters, numbers and dashes'),
  description: z.string().trim().max(500).optional().nullable(),
  price: z.number().int().min(0).max(100_000_000),
  yearly_price: z.number().int().min(0).max(1_000_000_000).nullable().optional(),
  currency: z.enum(['TZS', 'USD']).default('TZS'),
  is_active: z.boolean().default(true),
  max_products: z.number().int().min(1).max(1_000_000).nullable().optional(),
  commission_rate: z.number().min(0).max(100),
  display_order: z.number().int().min(0).max(1000).default(0),
  features: z.array(PlanFeature).max(30).default([]),
})
export type PlanInput = z.infer<typeof PlanInput>

export const PLAN_COLUMNS = 'id, name, slug, description, price, yearly_price, currency, is_active, max_products, commission_rate, display_order, term, updated_at'
