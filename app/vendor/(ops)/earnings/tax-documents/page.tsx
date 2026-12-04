import Link from "next/link";
import { FileText } from "lucide-react";
import { VendorShell } from "@/components/vendor-web/Shell";
import { BackLink, StateCard } from "@/components/vendor-web/ui/Rows";

export default function TaxDocumentsPage() {
  return (
    <VendorShell active="earnings">
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        <BackLink href="/vendor/earnings" label="Earnings" />
        <h1 className="text-[22px] font-bold leading-tight tracking-[-0.02em] text-[#0F1A33] sm:text-[26px]">Tax documents</h1>
        <StateCard
          icon={FileText}
          title="Statements will appear here"
          body="Settlements are set up by GlowVai. Once yours are, the statements and invoices GlowVai issues for your store will be listed here by financial year, with a download where a file is available. If you need a document now, contact GlowVai support."
        >
          <Link href="/vendor/support" className="inline-flex min-h-[48px] items-center rounded-full border border-[#0057FB]/30 px-6 text-[15px] font-semibold text-[#0057FB] hover:bg-[#EEF4FF]">
            Contact support
          </Link>
        </StateCard>
      </div>
    </VendorShell>
  );
}
