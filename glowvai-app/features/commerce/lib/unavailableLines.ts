// Bag lines that no open store near the delivery pincode can supply: what the server refused, and what to tell the customer.
// Pure functions only, tested in __tests__/checkout/unavailable-lines.test.ts.

const idList = (value: unknown): string[] => (Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string' && id !== '') : []);

/** The products named in a 409 UNAVAILABLE_NEARBY answer from POST /api/shop/orders. Empty for any other answer. */
export const refusedProductIds = (result: { status: number; data: unknown }): string[] => {
  const body = result.data as { code?: unknown; unavailableProductIds?: unknown } | null;
  return result.status === 409 && body?.code === 'UNAVAILABLE_NEARBY' ? idList(body.unavailableProductIds) : [];
};

/** The same ids, read from the cart screen's navigation params. */
export const readUnavailableIds = (params: unknown): string[] => idList((params as { unavailableProductIds?: unknown } | null)?.unavailableProductIds);

/** Names every item. `retry` is for a refused order, which can be sent again; otherwise checkout is stopped. */
export const unavailableNote = (lines: readonly { name: string; variantLabel?: string | null }[], retry = false): string => {
  const names = lines.map((l) => (l.variantLabel ? `${l.name} (${l.variantLabel})` : l.name)).join(', ');
  const one = lines.length === 1;
  return `Unavailable near you right now: ${names}. Remove ${one ? 'it' : 'them'} ${retry ? 'or try again later.' : 'or change your address to continue.'}`;
};
