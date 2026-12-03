// Which client made a /api/shop call. The native app sends "X-Glowvai-Client: app" on its calls; the website sends nothing.
// The value decides the `source` stored on a new account and on an order, so the admin Customers list can tell App from Web.
// Anything other than the one known value is the website (the header is a label, not a credential: it unlocks nothing).
export type ClientSource = "web_shop" | "customer_app";

export const CLIENT_HEADER = "x-glowvai-client";

export function clientSourceOf(headers: { get(name: string): string | null }): ClientSource {
  const v = (headers.get(CLIENT_HEADER) ?? "").trim().toLowerCase();
  return v === "app" || v === "customer_app" ? "customer_app" : "web_shop";
}
