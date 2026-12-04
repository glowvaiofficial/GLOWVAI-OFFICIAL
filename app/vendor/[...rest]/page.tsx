import { notFound } from "next/navigation";

// Any /vendor address that is not a real page shows the store's own "page not found" (app/vendor/not-found.tsx).
export default function VendorUnknownPage() {
  notFound();
}
