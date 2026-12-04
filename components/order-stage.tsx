"use client"

import { Badge } from '@/components/kit'

/** One short word for where an order is (payment + confirmation + delivery). */
export function stageBadge(o: { paymentStatus: string; status: string; confirmed?: boolean }) {
  if (o.status === 'cancelled') return <Badge tone="red">Cancelled</Badge>
  if (o.paymentStatus !== 'paid') return <Badge tone="slate">Not paid</Badge>
  if (o.confirmed === false) return <Badge tone="orange">To confirm</Badge>
  if (o.status === 'confirmed') return <Badge tone="violet">To prepare</Badge>
  if (o.status === 'shipped' || o.status === 'ready_for_pickup') return <Badge tone="blue">{o.status === 'shipped' ? 'On the way' : 'Ready for pickup'}</Badge>
  return <Badge tone="green">{o.status === 'picked_up' ? 'Picked up' : 'Delivered'}</Badge>
}

/** Was it paid? (or is the money going back) */
export function payBadge(o: { paymentStatus: string; refund?: string | null }) {
  if (o.refund === 'due') return <Badge tone="orange">Refund due</Badge>
  if (o.refund === 'paid') return <Badge>Refunded</Badge>
  if (o.paymentStatus === 'paid') return <Badge tone="green">Paid</Badge>
  return <Badge tone="red">{o.paymentStatus === 'failed' ? 'Payment failed' : 'Not paid'}</Badge>
}
