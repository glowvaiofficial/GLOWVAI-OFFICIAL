// Which client called /api/vendor. The vendor app sends "X-Glowvai-Client: vendor-app"; the vendor site sends nothing.
// A label for logs, analytics and the vendor record, not a credential: it unlocks nothing.
export type VendorClientSource = "vendor_app" | "vendor_web";

export const VENDOR_CLIENT_HEADER = "x-glowvai-client";

export function vendorClientOf(headers: { get(name: string): string | null }): VendorClientSource {
  const v = (headers.get(VENDOR_CLIENT_HEADER) ?? "").trim().toLowerCase();
  return v === "vendor-app" || v === "vendor_app" ? "vendor_app" : "vendor_web";
}
