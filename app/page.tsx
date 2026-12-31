import React from "react";
import Image from "next/image";
import Link from "next/link";
import { Art, Border, Brush, Closing, MainCta, type ART } from "@/components/art/art";
import { JsonLd } from "@/components/seo/JsonLd";
import { homeFaq } from "@/config/faq";
import { buildHomeGraph } from "@/lib/seo/entity-graph";
import { SITE_URL } from "@/lib/site-url";

export const metadata = { alternates: { canonical: `${SITE_URL}/` } };

const steps: { art: keyof typeof ART; title: string; text: string }[] = [
  { art: "scan", title: "Scan your face", text: "One photo in the app. Your report is ready in moments." },
  { art: "products", title: "Get what suits your skin", text: "Products that fit what the scan sees." },
  { art: "delivery", title: "At your door in 30 minutes", text: "Packed by a store near you in Vijayawada, brought by a rider." },
];

const prints: { art: keyof typeof ART; name: string; line: string }[] = [
  { art: "aloe", name: "Aloe vera", line: "Cool, light, quiet." },
  { art: "turmeric", name: "Turmeric", line: "From the kitchen, for the skin." },
  { art: "rose", name: "Rose", line: "Soft water, softer scent." },
  { art: "neem", name: "Neem", line: "Bitter leaf, clean feel." },
  { art: "sandalwood", name: "Sandalwood", line: "Ground slowly, on stone." },
  { art: "saffron", name: "Saffron", line: "A few threads are plenty." },
  { art: "honey", name: "Honey", line: "Thick, slow and kind." },
];

export default function HomePage() {
  return (
    <>
      <JsonLd data={buildHomeGraph()} />

      <section aria-labelledby="home-title" className="a-hero">
        <div className="gv-page a-hero-in">
          <div className="a-hero-words">
            <h1 id="home-title" className="a-h1">Scan your face. Find what suits you. <span className="a-blue">At your door in 30 minutes.</span></h1>
            <p className="a-lead mt-7">Skincare in Vijayawada, chosen by a scan of your own skin. If a product causes a reaction, we refund you.</p>
            <div className="a-actions"><MainCta from="hero" /><Link href="/how-it-works" className="a-link">How it works</Link></div>
          </div>
          <Image src="/art/hero.webp" width={1200} height={1326} priority sizes="(max-width: 900px) 100vw, 860px" className="a-hero-art" alt="Painting of a woman's face in profile, eyes closed. The back of her head dissolves into blue watercolour with a rose, jasmine and neem leaves in fine ink." />
        </div>
      </section>

      <Border />
      <section aria-labelledby="how-title" className="a-sec">
        <div className="gv-page">
          <h2 id="how-title" className="a-h2">Three small steps</h2>
          <Brush />
          <ol className="a-three">
            {steps.map((s) => (
              <li key={s.art}>
                <Art name={s.art} sizes="(max-width: 860px) 92vw, 380px" />
                <h3 className="a-h3 mt-4">{s.title}</h3>
                <p className="mt-2">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="refund-title" className="a-sec a-mist">
        <div className="gv-page a-pair">
          <Art name="hand" sizes="(max-width: 860px) 92vw, 560px" />
          <div>
            <h2 id="refund-title" className="a-h2">If your skin says no, we give your money back.</h2>
            <p className="a-lead mt-6">A new product is a small risk. We think that risk should be ours. If something you bought from Glowvai causes a reaction, tell us and we refund you.</p>
            <p className="mt-6"><Link href="/refund-program" className="a-link">Read how the refund works</Link></p>
          </div>
        </div>
      </section>

      <section aria-labelledby="prints-title" className="a-sec">
        <div className="gv-page">
          <h2 id="prints-title" className="a-h2">Old friends of Indian skin</h2>
          <Brush />
          <ul className="a-prints">
            {prints.map((p) => (
              <li key={p.art}>
                <div className="a-print"><Art name={p.art} sizes="(max-width: 860px) 44vw, 260px" /></div>
                <h3 className="a-h3">{p.name}</h3>
                <p className="a-small a-grey mt-1">{p.line}</p>
              </li>
            ))}
            <li className="flex flex-col justify-center"><p className="a-note">Names your grandmother already knew.</p></li>
          </ul>
        </div>
      </section>

      <Border />
      <section aria-labelledby="faq-title" className="a-sec">
        <div className="gv-page">
          <div className="a-pair">
            <h2 id="faq-title" className="a-h2">Before you ask</h2>
            <Art name="sprig" decorative />
          </div>
          <dl className="a-faq">
            {homeFaq.map((f) => (
              <div key={f.question}>
                <dt className="a-h3">{f.question}</dt>
                <dd>{f.answer}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <Closing id="end-title" title="Come early. Tell us what you think." text="We are opening Glowvai in Vijayawada, a few people at a time. Send us a message and we will save you a place." from="home_end" />
    </>
  );
}
