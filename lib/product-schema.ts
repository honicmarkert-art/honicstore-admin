/** Product fields the admin can set (validated on the server). */
import { z } from '@/lib/zod'

const url = z.string().trim().url().refine((u) => u.startsWith('https://'), 'Images must use https')

export const ProductInput = z.object({
  name: z.string().trim().min(3, 'Name is too short').max(200),
  brand: z.string().trim().max(80).optional().nullable(),
  model: z.string().trim().max(80).optional().nullable(),
  sku: z.string().trim().max(60).optional().nullable(),
  category_id: z.string().uuid().optional().nullable(),
  price: z.number().int().positive('Price must be more than 0').max(1_000_000_000),
  original_price: z.number().int().nonnegative().max(1_000_000_000).optional().nullable(),
  /** buying price per piece (owners only, never shown in the shop) */
  cost_price: z.number().nonnegative().max(1_000_000_000).optional().nullable(),
  stock_quantity: z.number().int().min(0).max(1_000_000),
  description: z.string().trim().max(20000).optional().nullable(),
  specifications: z.record(z.string().max(120), z.string().max(500)).optional().nullable(),
  image: url.optional().nullable(),
  gallery: z.array(url).max(20).optional().nullable(),
  shipping_size: z.enum(['small', 'medium', 'large']).optional().nullable(),
  free_delivery: z.boolean().optional(),
  is_hidden: z.boolean().optional(),
  is_featured: z.boolean().optional(),
  is_new: z.boolean().optional(),
  return_time_value: z.number().int().positive().max(365).optional().nullable(),
  /** Buy from China item (shipping by air or sea, priced from the size and weight below) */
  import_china: z.boolean().optional(),
  /** packed size and weight of one piece */
  weight_kg: z.number().positive().max(100_000).optional().nullable(),
  length_cm: z.number().positive().max(10_000).optional().nullable(),
  width_cm: z.number().positive().max(10_000).optional().nullable(),
  height_cm: z.number().positive().max(10_000).optional().nullable(),
  /** product video: YouTube / Vimeo link or a direct .mp4 (https) */
  video: url.optional().nullable(),
  /** 360° viewer link (https) */
  view360: url.optional().nullable(),
  /** same-day delivery in Dar es Salaam */
  same_day_delivery: z.boolean().optional(),
  /** pictures of the spec sheet / datasheet, shown under Specifications */
  specification_images: z.array(url).max(20).optional().nullable(),
  /** older extra photos ({ imageUrl }); the editor folds them into the gallery and saves [] */
  variant_images: z.array(z.object({ imageUrl: url })).max(20).optional(),
  /** web address part after the id: /products/<id>-<slug> */
  slug: z.string().trim().min(3).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use small letters, numbers and dashes').optional(),
})
export type ProductInputT = z.infer<typeof ProductInput>

export const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80)

/** Category fields the admin can set. */
export const CategoryInput = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).optional().nullable(),
  parent_id: z.string().uuid().optional().nullable(),
  image_url: z.string().trim().url().refine((u) => u.startsWith('https://')).optional().nullable(),
  is_active: z.boolean().optional(),
  display_order: z.number().int().min(0).max(10000).optional(),
})
