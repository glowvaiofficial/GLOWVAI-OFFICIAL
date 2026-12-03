"use client";

import Link from "next/link";
import { CreditCard, ShieldCheck } from "lucide-react";
import { VendorShell } from "@/components/vendor-web/Shell";
import { Card } from "@/components/vendor-web/ui/Card";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { Skeleton } from "@/components/vendor-web/ui/Skeleton";
import { BackLink, InfoRow, StateCard } from "@/components/vendor-web/ui/Rows";
import { useVendorMe } from "@/lib/vendor-web/session";

const REQUEST = "inline-flex min-h-[48px] items-center rounded-full border border-[#0057FB]/30 px-6 text-[15px] font-semibold text-[#0057FB] hover:bg-[#EAF2FF]";

/** The payout account on file. Only the last 4 digits and a masked IFSC ever reach the browser. Changes go through support. */
export default function BankAccountPage() {
  const { me, loading, error, refresh } = useVendorMe();
  const bank = me?.application?.bank ?? null;
  return (
    <VendorShell active="profile">
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        <BackLink href="/vendor/profile" label="Profile" />
        <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.01em] sm:text-[30px]">Bank account</h1>
        {!me && loading ? <Skeleton lines={4} /> : null}
        {!me && error ? (
          <Notice tone="error" title="Could not load your bank account" onRetry={() => void refresh()} retrying={loading}>
            {error}
          </Notice>
        ) : null}
        {me && !bank ? (
          <StateCard icon={CreditCard} title="No payout account on file" body="Your application has no bank details. Send a request and GlowVai's team will add your payout account with you.">
            <Link href="/vendor/support" className={REQUEST}>
              Request to add a bank account
            </Link>
          </StateCard>
        ) : null}
        {me && bank ? (
          <>
            <section className="vw-card overflow-hidden rounded-[24px] border border-[#0B1B3F]/[0.09] bg-white">
              <div className="border-b border-[#0B1B3F]/[0.08] px-5 py-4">
                <p className="text-[18px] font-semibold">{bank.bankName || "Payout account"}</p>
                <p className="text-[14px] text-[#4F5B76]">Account ending in {bank.accLast4}</p>
              </div>
              <dl className="divide-y divide-[#0B1B3F]/[0.08]">
                <InfoRow label="Account holder" value={bank.holderName} />
                <InfoRow label="IFSC" value={bank.ifscMasked} mono />
                <InfoRow label="Account number" value={`•••• ${bank.accLast4}`} mono />
                {bank.upiVpa ? <InfoRow label="UPI ID" value={bank.upiVpa} mono /> : null}
              </dl>
            </section>
            <p className="flex items-start gap-2 text-[14px] leading-relaxed text-[#4F5B76]">
              <ShieldCheck aria-hidden="true" width={18} height={18} className="mt-0.5 shrink-0 text-[#0057FB]" />
              For your safety, GlowVai never stores your full account number. Our team confirms your bank details with you before payouts start.
            </p>
            <Card title="Need to change this account?" description="Bank changes are checked by GlowVai's team to protect your payouts. Send a request and we will contact you.">
              <Link href="/vendor/support" className={REQUEST}>
                Request a change
              </Link>
            </Card>
          </>
        ) : null}
      </div>
    </VendorShell>
  );
}
