/** Phone payment requests (Snippe), sent and checked by the shop, which owns the payment keys and the webhook. Server only. */
import { siteUrl } from '@/lib/email-links'

type Reply = { success?: boolean; error?: string; paymentStatus?: 'paid' | 'pending' | 'failed'; failureReason?: string }
const call = async (path: string, body?: unknown): Promise<Reply> => {
  try {
    const r = await fetch(`${siteUrl()}/api/payment/snippe${path}`, { method: body ? 'POST' : 'GET', cache: 'no-store', signal: AbortSignal.timeout(25_000), ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) })
    return (await r.json()) as Reply
  } catch { return { success: false, error: 'The payment service did not answer. Try again.' } }
}
/** Ask the customer's phone to approve the payment of an order. */
export const requestPayment = (reference: string, amount: number, phone: string) => call('', { orderId: reference, amount, customerDetails: { phone } })
/** Was it paid? The shop checks with Snippe and marks the order paid when it was. */
export const paymentStatus = (reference: string) => call(`?orderReference=${encodeURIComponent(reference)}`)
