"use client";

import Link from "next/link";
import { VendorShell } from "@/components/vendor-web/Shell";
import { DocumentsCard } from "@/components/vendor-web/DocumentsCard";
import { Card } from "@/components/vendor-web/ui/Card";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { Skeleton } from "@/components/vendor-web/ui/Skeleton";
import { StatusChip } from "@/components/vendor-web/ui/StatusChip";
import { BackLink, InfoRow, RowGroup, SectionLabel } from "@/components/vendor-web/ui/Rows";
import { formatIst, STATE_COPY } from "@/lib/vendor-web/copy";
import { useVendorSession } from "@/lib/vendor-web/session";

/** Verification and compliance: approval state, notes and document requests from GlowVai's team, the documents, details on file. */
export default function CompliancePage() {
  const s = useVendorSession();
  const me = s.me;
  const app = me?.application ?? null;
  return (
    <VendorShell active="profile">
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        <BackLink href="/vendor/profile" label="Profile" />
        <h1 className="text-[22px] font-bold leading-tight tracking-[-0.02em] text-[#0F1A33] sm:text-[26px]">Verification</h1>
        {!me && s.loading ? <Skeleton lines={4} /> : null}
        {!me && s.error ? (
          <Notice tone="error" title="Could not load your verification status" onRetry={() => void s.refresh()} retrying={s.loading}>
            {s.error}
          </Notice>
        ) : null}
        {me ? (
          <>
            <Card title="Store status">
              <StatusChip tone={STATE_COPY[me.state].tone}>{STATE_COPY[me.state].label}</StatusChip>
              <p className="mt-3 text-[15px] leading-relaxed text-[#475569]">{STATE_COPY[me.state].summary}</p>
              {me.reason ? (
                <div className="mt-3 rounded-2xl bg-[#F4F7FD] p-4">
                  <p className="text-[13px] font-semibold text-[#475569]">Note from GlowVai&apos;s team</p>
                  <p className="mt-1 text-[15px]">{me.reason}</p>
                </div>
              ) : null}
            </Card>

            {app && me.state !== "SUSPENDED" ? <DocumentsCard requested={me.requestedDocuments ?? []} onChanged={() => void s.refresh()} /> : null}

            <SectionLabel>Details on file</SectionLabel>
            <RowGroup>
              <InfoRow label="PAN" value={app?.panLast4 ? `Ending in ${app.panLast4}` : ""} mono />
              <InfoRow label="GSTIN" value={app?.gstNumber || "Not GST-registered"} mono />
              <InfoRow label="Registration number" value={app?.businessRegistrationNumber ?? ""} />
              <InfoRow label="Application submitted" value={app?.submittedAt ? formatIst(app.submittedAt) : ""} />
            </RowGroup>
            <Link href="/vendor/support" className="inline-flex min-h-[48px] items-center self-start rounded-full border border-[#0057FB]/30 px-6 text-[15px] font-semibold text-[#0057FB] hover:bg-[#EEF4FF]">
              Request a change
            </Link>
          </>
        ) : null}
      </div>
    </VendorShell>
  );
}
