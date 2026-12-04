import { z } from '@/lib/zod'

/** Products of a sale or order at the shop counter. */
export const DeskItems = z.array(z.object({
  product_id: z.number().int().positive(), variant_id: z.number().int().positive().nullable(),
  quantity: z.number().int().min(1).max(100_000), price: z.number().int().min(0).max(1_000_000_000),
})).min(1, 'Add a product first').max(100)
/** Delivery fee (or a discount, below zero) of the online order */
export const Extra = z.number().int().min(-1_000_000_000).max(1_000_000_000)
