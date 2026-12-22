import React from "react";
import { Container } from "@/components/ui/Container";
import "@/components/pages/inner-pages.css";

export default function ProductLoading() {
  return (
    <div className="min-h-screen bg-paper py-12 text-ink sm:py-20" role="status">
      <span className="sr-only">Loading the product</span>
      <Container>
        <div className="grid animate-pulse grid-cols-1 gap-10 motion-reduce:animate-none lg:grid-cols-12" aria-hidden="true">
          <div className="aspect-square rounded-[28px] bg-paper-deep sm:aspect-[4/5] sm:rounded-[32px] lg:col-span-7" />
          <div className="gv-pg-card space-y-6 self-start p-6 sm:p-8 lg:col-span-5">
            <div className="h-4 w-32 rounded-full bg-paper-deep" />
            <div className="h-10 w-full rounded-full bg-paper-deep" />
            <div className="h-6 w-48 rounded-full bg-paper-deep" />
            <div className="h-14 w-full rounded-full bg-paper-deep" />
          </div>
        </div>
      </Container>
    </div>
  );
}
