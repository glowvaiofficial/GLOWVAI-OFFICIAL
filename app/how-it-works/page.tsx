import React from "react";
import Link from "next/link";
import { Art, Brush, Closing, type ART } from "@/components/art/art";
import { pageMeta } from "@/lib/seo/page-meta";

export const metadata = pageMeta("/how-it-works", "How it works", "Scan your face in the Glowvai app, read your skin report, order what suits you and get it in about 30 minutes in Vijayawada.");

const parts: { id: string; art: keyof typeof ART; title: string; text: string[]; note?: string }[] = [
  { id: "scan", art: "scan", title: "The scan", text: ["Open the app, find some daylight and take one photo of your face. A few short questions follow, so we know how your skin usually feels.", "The photo is read on your own phone. It is not sent to anyone while it is being read."], note: "Wash your face first. No make-up, no filter." },
  { id: "report", art: "report", title: "The skin report", text: ["The report shows your skin type and the areas that could use some care, marked on your own photo.", "It is a cosmetic check, not a medical diagnosis. For a skin condition, please see a doctor."] },
  { id: "order", art: "order", title: "The order", text: ["Beside your report you find products that suit it, with the full price. Nothing is added to your basket for you.", "Choose one, or none. Pay online or in cash at the door."] },
  { id: "delivery", art: "delivery", title: "The delivery", text: ["A partner store near you packs the order and a rider brings it, in about 30 minutes in covered areas of Vijayawada.", "It is an honest estimate, not a race. Rain, traffic and stock can add time."] },
];

export default function HowItWorksPage() {
  return (
    <>
      <section aria-labelledby="how-title" className="a-sec-tight">
        <div className="gv-page">
          <h1 id="how-title" className="a-h1 max-w-[14ch]">From a photo to your door</h1>
          <Brush />
        </div>
      </section>
      {parts.map((p, i) => (
        <section key={p.id} id={p.id} aria-labelledby={`${p.id}-title`} className={`a-sec-tight${i % 2 ? " a-mist" : ""}`}>
          <div className={`gv-page a-pair a-plate${i % 2 ? " a-pair-flip" : ""}`}>
            <Art name={p.art} priority={i === 0} />
            <div className="a-stack">
              <h2 id={`${p.id}-title`} className="a-h2">{p.title}</h2>
              {p.text.map((t) => <p key={t} className="a-lead">{t}</p>)}
              {p.note && <p className="a-note a-blue">{p.note}</p>}
            </div>
          </div>
        </section>
      ))}
      <section aria-labelledby="after-title" className="a-sec">
        <div className="gv-page a-stack">
          <h2 id="after-title" className="a-h2 max-w-[20ch]">And if a product does not suit you</h2>
          <p className="a-lead">Tell us within its refund period. If it caused a reaction, you get your money back. <Link href="/refund-program" className="a-link">See the refund program</Link></p>
        </div>
      </section>
      <Closing id="end-title" title="Want to try the scan?" text="The app is for Android phones. Message us and we will tell you how to join." from="how_end" />
    </>
  );
}
