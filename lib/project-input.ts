/** Project form rules, shared by the project API routes. */
import { z } from '@/lib/zod'
import { CATEGORIES, STAGES } from '@/lib/projects'

export const ProjectInput = z.object({
  client_name: z.string().trim().min(2, 'Enter the client name').max(200),
  title: z.string().trim().max(200).optional().nullable(),
  category: z.enum(CATEGORIES).optional().nullable(),
  stage: z.enum(STAGES).optional(),
  client_phone: z.string().trim().max(40).optional().nullable(),
  client_email: z.string().trim().max(200).optional().nullable(),
  institution: z.string().trim().max(200).optional().nullable(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
  delivered_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
  notes: z.string().max(4000).optional(),
})
export const clean = (b: Record<string, unknown>) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v === '' ? null : v]))
