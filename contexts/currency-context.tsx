/** Every amount in Honic's records is in Tanzanian shillings. */
const formatPrice = (amount: number | string | null | undefined) => {
  const n = typeof amount === 'number' ? amount : parseFloat(String(amount ?? 0))
  return `TSh ${(Number.isFinite(n) ? n : 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}`
}

export function useCurrency() {
  return { currency: 'TZS' as const, formatPrice }
}
