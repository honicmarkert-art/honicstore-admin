/** Shop counter: sales made in the physical shop. Shared by the server and the browser. */
export const COUNTER_PAID = { cash: 'Cash', mobile_money: 'Mobile money', bank: 'Bank', phone: 'Phone payment' } as const
export type CounterPaid = keyof typeof COUNTER_PAID

/** Mobile money service of a Tanzanian number, from its first digits (same list as the shop's checkout); null when not known. */
export function mobileMoney(phone: string) {
  const p = phone.replace(/\D/g, '').replace(/^(255|0)/, '').slice(0, 2)
  return ['74', '75', '76'].includes(p) ? 'M-Pesa (Vodacom)' : ['68', '69', '78'].includes(p) ? 'Airtel Money' : ['65', '67', '71', '77'].includes(p) ? 'Mixx by Yas' : ['61', '62'].includes(p) ? 'HaloPesa (Halotel)' : null
}

export type SaleLine = { name: string; variant: string | null; quantity: number; price: number }
export type Sale = {
  id: string; no: number; total: number; paidVia: CounterPaid; at: string; by: string
  voided: boolean; voidReason: string | null; items: SaleLine[]
}

/** Tanzania date (UTC+3), YYYY-MM-DD */
export const tzDay = (d: Date | string = new Date()) => new Date(new Date(d).getTime() + 3 * 3600_000).toISOString().slice(0, 10)

/** WhatsApp link with the receipt written in it; without a valid phone, WhatsApp asks who to send it to. */
export function receiptLink(sale: Pick<Sale, 'no' | 'total' | 'paidVia' | 'at' | 'items'>, phone = '') {
  const money = (n: number) => `TSh ${Math.round(n).toLocaleString('en-US')}`
  const text = [
    '*Honic Company Store*',
    `Receipt S-${sale.no} · ${new Date(sale.at).toLocaleString('en-GB', { timeZone: 'Africa/Dar_es_Salaam', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`,
    '',
    ...sale.items.map((i) => `${i.quantity} × ${i.name}${i.variant ? ` (${i.variant})` : ''}: ${money(i.quantity * i.price)}`),
    '',
    `*Total: ${money(sale.total)}*`,
    `Paid: ${COUNTER_PAID[sale.paidVia]}`,
    'Asante! / Thank you!',
  ].join('\n')
  const digits = phone.replace(/\D/g, '')
  const to = /^0\d{9}$/.test(digits) ? `255${digits.slice(1)}` : /^[67]\d{8}$/.test(digits) ? `255${digits}` : /^\d{11,15}$/.test(digits) ? digits : ''
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`
}
