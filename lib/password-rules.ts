import { z } from '@/lib/zod'

/** Admin passwords: 10 to 72 characters (72 is the most Supabase keeps), with at least one letter and one number. */
export const STAFF_PASSWORD = z.string()
  .min(10, 'Use at least 10 characters for the password')
  .max(72, 'Use at most 72 characters for the password')
  .regex(/[A-Za-z]/, 'The password needs at least one letter')
  .regex(/\d/, 'The password needs at least one number')
