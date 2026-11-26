/**
 * Honic's own seller accounts (server only). Products listed under these accounts are Honic's own
 * stock: they show as "Honic", and Honic never "owes" itself a payout.
 * Set HONIC_OWN_SELLER_IDS to the profile ids, comma separated.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const honicSellerIds = (): string[] => (process.env.HONIC_OWN_SELLER_IDS || '').split(',').map((s) => s.trim()).filter((s) => UUID.test(s))
export const isHonicSeller = (id: string | null | undefined) => !id || honicSellerIds().includes(id)
