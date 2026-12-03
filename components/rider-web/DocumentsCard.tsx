"use client";

// One upload slot per document, with a status chip each (Missing, Received, Approved, Rejected with the team's reason,
// Requested again). Used on the onboarding Documents step and on the status page. Photos are shrunk in the browser to fit 300 KB.
import { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/vendor-web/ui/Card";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { StatusChip } from "@/components/vendor-web/ui/StatusChip";
import { riderFetch } from "@/lib/rider-web/api";
import { DOC_KEYS, type DocKey, type DocSummary } from "@/lib/rider/application";
import type { DocReview } from "@/lib/rider/state";

const HINT: Record<DocKey, string> = {
  aadhaar_front: "Front of your Aadhaar card",
  aadhaar_back: "Back of your Aadhaar card",
  pan: "Photo of your PAN card",
  licence_front: "Front of your driving licence",
  licence_back: "Back of your driving licence",
  rc_front: "Front of the registration certificate",
  rc_back: "Back of the registration certificate",
  insurance: "Current insurance policy or certificate",
  selfie: "A clear photo of your face, no cap or sunglasses",
  vehicle_photo: "Your vehicle with the number plate visible",
  id_selfie: "Optional: you holding your ID next to your face",
};

const MAX_BYTES = 280 * 1024;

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

export function DocumentsCard({
  keys,
  reviews = {},
  requested = [],
  optional = ["id_selfie"],
  onChanged,
}: {
  keys: DocKey[];
  reviews?: Record<string, DocReview>;
  requested?: string[];
  optional?: DocKey[];
  onChanged?: () => void;
}) {
  const [docs, setDocs] = useState<DocSummary[] | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setDocs((await riderFetch<{ documents: DocSummary[] }>("/documents")).documents);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function pick(key: DocKey, file: File | undefined) {
    if (!file) return;
    setBusyKey(key);
    setError(null);
    setNote(null);
    try {
      const url = await toDataUrl(file);
      const res = await riderFetch<{ documents: DocSummary[]; resubmitted: boolean }>("/documents", { key, dataUrl: url });
      setDocs(res.documents);
      setNote(res.resubmitted ? "Thank you. Everything we asked for is in, and your application is back in review." : "Saved.");
      onChanged?.();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <Card title="Documents" description="Photos or PDFs up to 300 KB each. Only GlowVai's verification team can open them. They are never shown publicly.">
      {error ? <Notice tone="error" onRetry={() => void load()}>{error}</Notice> : null}
      {note ? <p className="mb-2 text-[14px] font-semibold text-[#0B6B3A]" role="status">{note}</p> : null}
      <ul className="flex flex-col gap-3">
        {keys.map((key) => {
          const have = docs?.find((d) => d.key === key);
          const review = reviews[key];
          const asked = requested.includes(DOC_KEYS[key]);
          const rejected = review?.status === "REJECTED";
          return (
            <li key={key} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#0B1B3F]/[0.09] p-3" data-testid={`doc-${key}`}>
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-[#0B1B3F]">
                  {DOC_KEYS[key]}
                  {optional.includes(key) ? <span className="ml-2 text-[12px] font-normal text-[#4F5B76]">optional</span> : null}
                </p>
                <p className="text-[13px] text-[#4F5B76]">
                  {have ? `Uploaded ${new Date(have.uploadedAt).toLocaleDateString("en-IN")} · ${Math.max(1, Math.round(have.size / 1024))} KB` : HINT[key]}
                </p>
                {rejected && review?.reason ? <p className="mt-1 text-[13px] font-semibold text-[#9B2418]">Team note: {review.reason}</p> : null}
              </div>
              <div className="flex items-center gap-2">
                {rejected ? (
                  <StatusChip tone="bad">Rejected</StatusChip>
                ) : asked ? (
                  <StatusChip tone="warn">Requested</StatusChip>
                ) : review?.status === "APPROVED" ? (
                  <StatusChip tone="ok">Approved</StatusChip>
                ) : have ? (
                  <StatusChip tone="info">Received</StatusChip>
                ) : (
                  <StatusChip>Missing</StatusChip>
                )}
                <label className="inline-flex min-h-[48px] cursor-pointer items-center rounded-full border border-[#0057FB] px-4 text-[14px] font-semibold text-[#0057FB]">
                  {busyKey === key ? "Uploading…" : have ? "Replace" : "Upload"}
                  <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only" disabled={busyKey !== null} onChange={(e) => void pick(key, e.target.files?.[0])} />
                </label>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
