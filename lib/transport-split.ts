/** Share one transport payment over products, in whole shillings that add up to exactly the payment. */
export type SplitBy = 'value' | 'pieces'
export function splitTransport(amount: number, lines: { quantity: number; buying: number | null }[], by: SplitBy): number[] {
  const weight = lines.map((l) => l.quantity * (by === 'value' ? l.buying || 0 : 1))
  const total = weight.reduce((n, w) => n + w, 0)
  if (!total) return lines.map(() => 0)
  let seen = 0, given = 0
  return weight.map((w) => { seen += w; const upTo = Math.round((amount * seen) / total); const share = upTo - given; given = upTo; return share })
}
