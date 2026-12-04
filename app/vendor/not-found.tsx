import Link from "next/link";
import { SearchX } from "lucide-react";

export const metadata = { title: "Page not found | GlowVai store" };

export default function VendorNotFound() {
  return (
    <main id="main" className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
      <span aria-hidden="true" className="grid h-14 w-14 place-items-center rounded-full bg-[#EEF3FF] text-[#0057FB]">
        <SearchX width={26} height={26} />
      </span>
      <h1 className="text-[22px] font-bold tracking-[-0.02em] text-[#0F172A]">We could not find that page</h1>
      <p className="text-[15px] leading-relaxed text-[#475569]">The link may be old or mistyped. Go back to your store and pick it from the menu.</p>
      <Link href="/vendor" className="vw-press mt-2 inline-flex min-h-[48px] items-center justify-center rounded-[10px] bg-[#0057FB] px-6 text-[15px] font-semibold text-white hover:bg-[#0046CC]">
        Go to your store
      </Link>
    </main>
  );
}
