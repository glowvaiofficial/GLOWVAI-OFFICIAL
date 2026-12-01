"use client";

import React, { useEffect } from "react";
import { StatusPage } from "@/components/pages/StatusPage";
import { pillCta } from "@/components/home/shared";

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Error caught:", error);
  }, [error]);

  return (
    <StatusPage
      id="err-title"
      eyebrow="Something went wrong"
      mark="!"
      title="We hit a snag on our end."
      body="It is a temporary problem. Try again, or come back to the home page."
    >
      <button type="button" onClick={() => reset()} className={pillCta}>
        Try again
      </button>
    </StatusPage>
  );
}
