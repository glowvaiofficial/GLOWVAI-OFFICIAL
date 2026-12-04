"use client";

import { formatDate } from "@/lib/vendor-web/ops/time";
import { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/vendor-web/ui/Card";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { StatusChip } from "@/components/vendor-web/ui/StatusChip";
import { fetchDocuments, uploadDocument, type VendorDocument } from "@/lib/vendor-web/ops/api";
import { messageFor } from "@/lib/vendor-web/ops/copy";

const SLOTS: { key: VendorDocument["key"]; name: string; hint: string }[] = [
  { key: "pan", name: "PAN card", hint: "Photo or PDF of the PAN card" },
  { key: "gst", name: "GST certificate", hint: "If your store is GST registered" },
  { key: "licence", name: "Shop licence", hint: "Shop or trade licence, or business registration" },
  { key: "bank", name: "Bank proof", hint: "Cancelled cheque or passbook first page" },
];

const MAX_BYTES = 280 * 1024;

/** Shrinks a photo until it fits the upload limit. PDFs cannot be shrunk here, so they must already be small. */
async function toDataUrl(file: File): Promise<string> {
  if (file.type === "application/pdf") {
    if (file.size > MAX_BYTES) throw new Error("That PDF is larger than 300 KB. Use a smaller PDF or upload a photo instead.");
    return readAsDataUrl(file);
  }
  if (!file.type.startsWith("image/")) throw new Error("Choose a photo (JPG, PNG, WebP) or a PDF.");
  const bitmap = await createImageBitmap(file);
  let side = Math.min(1600, Math.max(bitmap.width, bitmap.height));
  for (let attempt = 0; attempt < 6; attempt++) {
    const scale = side / Math.max(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL("image/jpeg", 0.72);
    // Base64 is 4/3 the size of the file.
    if ((url.length * 3) / 4 <= MAX_BYTES) return url;
    side = Math.round(side * 0.75);
  }
  throw new Error("That photo is too detailed to shrink. Try a clearer, smaller photo.");
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("We could not read that file."));
    r.readAsDataURL(file);
  });
}

export function DocumentsCard({ requested, onChanged }: { requested: string[]; onChanged?: () => void }) {
  const [docs, setDocs] = useState<VendorDocument[] | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setDocs((await fetchDocuments()).documents);
      setError(null);
    } catch (err) {
      setError(messageFor(err));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function pick(key: VendorDocument["key"], file: File | undefined) {
    if (!file) return;
    setBusyKey(key);
    setError(null);
    setNote(null);
    try {
      const url = await toDataUrl(file);
      const res = await uploadDocument(key, url);
      setDocs(res.documents);
      setNote(res.resubmitted ? "Thank you. Everything we asked for is in, and your application is back in review." : "Saved.");
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error && !("code" in err) ? err.message : messageFor(err));
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <Card title="Documents" description="Photos or PDFs up to 300 KB each. Only GlowVai's verification team can open them.">
      {error ? <Notice tone="error" onRetry={() => void load()}>{error}</Notice> : null}
      {note ? <p className="mb-2 text-[14px] font-semibold text-[#0B6B3A]" role="status">{note}</p> : null}
      <ul className="flex flex-col gap-3">
        {SLOTS.map((slot) => {
          const have = docs?.find((d) => d.key === slot.key);
          const asked = requested.includes(slot.name);
          return (
            <li key={slot.key} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E8F0] p-3" data-testid={`doc-${slot.key}`}>
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-[#0F172A]">{slot.name}</p>
                <p className="text-[13px] text-[#475569]">
                  {have ? `Uploaded ${formatDate(have.uploadedAt)} · ${Math.max(1, Math.round(have.size / 1024))} KB` : slot.hint}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {asked ? <StatusChip tone="warn">Requested</StatusChip> : have ? <StatusChip tone="ok">Received</StatusChip> : <StatusChip>Missing</StatusChip>}
                <label className="inline-flex min-h-[48px] cursor-pointer items-center rounded-full border border-[#0057FB] px-4 text-[14px] font-semibold text-[#0057FB]">
                  {busyKey === slot.key ? "Uploading…" : have ? "Replace" : "Upload"}
                  <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only" disabled={busyKey !== null} onChange={(e) => void pick(slot.key, e.target.files?.[0])} />
                </label>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
