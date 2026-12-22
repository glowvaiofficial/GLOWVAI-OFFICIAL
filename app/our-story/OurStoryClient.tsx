"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight, MapPin, ScanLine, ChevronDown } from "lucide-react";
import { Section, SectionTitle, focusRing, pillCta } from "@/components/home/shared";
import { PageHero, SectionHead, textLink } from "@/components/pages/PageKit";
import { storyData } from "@/config/story";
import { ScanDial } from "@/components/motion/ScanDial";

const facts = [
  { k: "Free", v: "Skin scan in the GlowVai app" },
  { k: "Local", v: "Built in Andhra Pradesh" },
  { k: "Independent", v: "We retail skincare, we do not make it" },
];

const faqs = [
  { q: "What is GLOW VAI?", a: "GLOW VAI is a skincare platform from India: a free skin scan in the GlowVai app, a simple routine, and doorstep delivery." },
  {
    q: "Who founded GLOW VAI?",
    a: "GLOW VAI was founded by Sardar Musthafa (Founder), Rehmit (Co-Founder and Head of Marketing, Sales and Revenue), and Nalla Satvik (Co-Founder and Technical Lead) in Andhra Pradesh, India.",
  },
  { q: "Does GLOW VAI make its own products?", a: "No. GLOW VAI is an independent retailer and does not manufacture the products it sells." },
  { q: "How do I contact GLOW VAI?", a: "Email glowvai.official@gmail.com, or call or WhatsApp +91 89778 55998." },
];

const tabRing = focusRing;

export default function OurStoryClient() {
  const [fi, setFi] = useState(0);
  const [ti, setTi] = useState(0);
  const [open, setOpen] = useState<number | null>(0);
  const [faqOpen, setFaqOpen] = useState<number | null>(0);

  const founder = storyData.founders[fi];
  const evt = storyData.timeline[ti];

  // Below lg the period list is stacked above the story, so a tap would change text that is off screen.
  const pickEvent = (i: number) => {
    setTi(i);
    if (window.matchMedia("(max-width: 1023px)").matches) {
      document.getElementById("event-panel")?.scrollIntoView({ block: "start" });
    }
  };

  return (
    <div className="bg-paper text-ink">
      <PageHero
        id="story-hero"
        n="01"
        label="About GLOW VAI"
        crumbs={[{ label: "Our story" }]}
        title={<>Skincare that starts with a <span className="text-brand">selfie.</span></>}
        intro="GLOW VAI is a skincare platform from India. We pair a free skin scan in the GlowVai app with quick ordering, so choosing a routine is clear and quick."
        actions={
          <>
            <Link href="/face-analysis" className={pillCta}>
              <ScanLine className="h-5 w-5" aria-hidden="true" />
              <span>Skin scan in our app</span>
            </Link>
            <Link href="/shop" className={textLink}>
              <span>or browse the shop</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </>
        }
        aside={
          <ul className="gv-card gv-tilt divide-y divide-ink/10 px-6">
            {facts.map((f) => (
              <li key={f.k} className="py-5">
                <p className="font-display text-2xl font-bold text-brand">{f.k}</p>
                <p className="text-[15px] text-ink-muted">{f.v}</p>
              </li>
            ))}
          </ul>
        }
      />

      {/* Founders: pick one, read their story in place */}
      <Section tone="deep" labelledBy="founders-title" id="founders">
        <SectionHead n="02" label="Founding team" id="founders-title" title="Meet the three founders." intro="Pick a name to read their story." className="mb-0" />

        <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-x-12 gap-y-8">
          <div role="tablist" aria-label="Founders" className="lg:col-span-4 self-start flex flex-col gap-3">
            {storyData.founders.map((f, i) => (
              <button
                key={f.id}
                role="tab"
                id={`tab-${f.id}`}
                aria-selected={i === fi}
                aria-controls="founder-panel"
                type="button"
                onClick={() => {
                  setFi(i);
                  setOpen(0);
                }}
                className={`w-full flex items-center gap-4 text-left p-3 rounded-full transition-shadow ${tabRing} ${i === fi ? "bg-white gv-ring" : "bg-white/60 hover:bg-white gv-ring-soft"}`}
              >
                <span className="relative w-14 h-14 shrink-0 rounded-full overflow-hidden bg-paper">
                  <Image src={f.image} alt="" fill sizes="56px" className={`object-cover ${f.id === "rahimath" ? "object-top" : "object-center"}`} />
                </span>
                <span className="min-w-0">
                  <span className="block font-display font-semibold text-lg leading-tight">{f.name}</span>
                  <span className="block text-sm text-ink-muted">{f.role}</span>
                </span>
              </button>
            ))}
          </div>

          <div id="founder-panel" role="tabpanel" aria-labelledby={`tab-${founder.id}`} className="lg:col-span-8 gv-card gv-reveal p-6 sm:p-8">
            <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-6">
              <div className="relative aspect-[4/5] rounded-[24px] overflow-hidden bg-paper">
                <Image
                  src={founder.image}
                  alt={`${founder.name}, ${founder.role} at GLOW VAI`}
                  fill
                  sizes="(max-width: 640px) 80vw, 200px"
                  className={`object-cover ${founder.id === "rahimath" ? "object-top" : "object-center"}`}
                />
              </div>
              <div>
                <p className="flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.12em] text-ink-muted">
                  <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                  {founder.location}
                </p>
                <h3 className="mt-2 font-display font-bold text-3xl leading-tight">{founder.name}</h3>
                <p className="text-brand font-semibold">{founder.role}</p>
                <p className="mt-4 text-lg leading-snug text-ink">&ldquo;{founder.tagline}&rdquo;</p>
                <p className="mt-4 font-display font-semibold text-lg">{founder.storyTitle}</p>
                <p className="text-sm text-ink-muted">{founder.storySubtitle}</p>
              </div>
            </div>

            <ul className="mt-8 border-t border-ink/20">
              {founder.sections.map((sec, i) => (
                <li key={sec.title} className="border-b border-ink/20">
                  <h4>
                    <button
                      type="button"
                      aria-expanded={open === i}
                      onClick={() => setOpen(open === i ? null : i)}
                      className={`w-full flex items-center justify-between gap-4 py-4 text-left font-display font-semibold text-lg ${focusRing}`}
                    >
                      <span>
                        <span className="font-mono text-sm text-brand mr-3">{String(i + 1).padStart(2, "0")}</span>
                        {sec.title}
                      </span>
                      <ChevronDown className={`w-5 h-5 shrink-0 transition-transform ${open === i ? "rotate-180" : ""}`} aria-hidden="true" />
                    </button>
                  </h4>
                  {open === i && (
                    <div className="pb-5 space-y-3 text-[15px] leading-relaxed text-ink-muted max-w-[68ch]">
                      {sec.content.map((p, k) => (
                        <p key={k}>{p}</p>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Section>

      {/* Timeline: pick a period */}
      <Section labelledBy="timeline-title">
        <SectionHead n="03" label="Milestones" id="timeline-title" title="From a conversation to a company." className="mb-0" />
        <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-x-12 gap-y-8">
          <div role="tablist" aria-label="Timeline" aria-orientation="vertical" className="lg:col-span-4 self-start flex flex-col gap-2">
            {storyData.timeline.map((e, i) => (
              <button
                key={e.period}
                role="tab"
                id={`ev-${i}`}
                aria-selected={i === ti}
                aria-controls="event-panel"
                type="button"
                onClick={() => pickEvent(i)}
                className={`w-full text-left py-4 px-5 rounded-[20px] transition-colors ${tabRing} ${i === ti ? "bg-brand text-white" : "bg-white/70 hover:bg-white gv-ring-soft"}`}
              >
                <span className={`block font-mono text-xs uppercase tracking-[0.12em] ${i === ti ? "text-white/85" : "text-ink-muted"}`}>{e.period}</span>
                <span className="block font-display font-semibold text-base leading-snug">{e.title}</span>
              </button>
            ))}
          </div>
          <div id="event-panel" role="tabpanel" aria-labelledby={`ev-${ti}`} className="lg:col-span-8 gv-card p-6 sm:p-8 flex flex-col justify-between gap-10 min-h-[420px]">
            <div>
              <p className="font-mono text-sm uppercase tracking-[0.12em] text-brand">{evt.period}</p>
              <h3 className="mt-2 font-display font-bold text-[clamp(1.75rem,1.3rem+1.6vw,2.5rem)] leading-tight">{evt.title}</h3>
              <ul className="mt-5 space-y-3 text-[17px] leading-relaxed text-ink-muted max-w-[62ch]">
                {evt.description.map((d, i) => (
                  <li key={i} className="pl-5 relative before:content-[''] before:absolute before:left-0 before:top-[0.7em] before:w-2 before:h-px before:bg-brand">
                    {d}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p aria-hidden="true" className="font-display font-semibold leading-[0.8] tracking-[-0.06em] text-brand text-[clamp(7rem,4rem+12vw,13rem)] [font-feature-settings:'tnum']">
                {String(ti + 1).padStart(2, "0")}
                <span className="text-ink-muted text-[0.35em] tracking-normal"> / {String(storyData.timeline.length).padStart(2, "0")}</span>
              </p>
              <div className="mt-6 h-1.5 rounded-[3px] bg-ink/10 overflow-hidden" role="progressbar" aria-label="Story progress" aria-valuemin={1} aria-valuemax={storyData.timeline.length} aria-valuenow={ti + 1}>
                <div className="h-full bg-brand transition-all" style={{ width: `${((ti + 1) / storyData.timeline.length) * 100}%` }} />
              </div>
              <div className="mt-5 flex gap-3">
                <button
                  type="button"
                  onClick={() => setTi(Math.max(0, ti - 1))}
                  disabled={ti === 0}
                  className={`inline-flex items-center gap-2 min-h-[48px] px-5 rounded-full bg-white gv-ring-soft font-semibold disabled:opacity-40 ${focusRing}`}
                >
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Previous
                </button>
                <button
                  type="button"
                  onClick={() => setTi(Math.min(storyData.timeline.length - 1, ti + 1))}
                  disabled={ti === storyData.timeline.length - 1}
                  className={`inline-flex items-center gap-2 min-h-[48px] px-5 rounded-full bg-brand text-white font-semibold disabled:opacity-40 ${focusRing}`}
                >
                  Next <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </Section>

      {/* FAQ */}
      <Section id="faq" tone="deep" labelledBy="story-faq" pad="tight">
        <SectionHead n="04" label="Questions" id="story-faq" title="Questions about GLOW VAI" className="mb-0" />
        <ul className="mt-8 max-w-[860px] space-y-3">
          {faqs.map((f, i) => (
            <li key={f.q} className={`gv-card ${faqOpen === i ? "gv-ring-soft" : ""}`}>
              <h3>
                <button
                  type="button"
                  aria-expanded={faqOpen === i}
                  onClick={() => setFaqOpen(faqOpen === i ? null : i)}
                  className={`w-full flex items-center justify-between gap-4 px-5 sm:px-7 py-5 text-left font-display font-semibold text-lg rounded-[24px] ${focusRing}`}
                >
                  {f.q}
                  <ChevronDown className={`w-5 h-5 shrink-0 transition-transform ${faqOpen === i ? "rotate-180" : ""}`} aria-hidden="true" />
                </button>
              </h3>
              {faqOpen === i && <p className="px-5 sm:px-7 pb-6 text-ink-muted max-w-[62ch]">{f.a}</p>}
            </li>
          ))}
        </ul>
      </Section>

      {/* Closing */}
      <Section tone="ink" labelledBy="story-cta" pad="md" bleed className="relative isolate overflow-hidden">
        <ScanDial className="gv-band-dial" />
        <div className="gv-page grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
          <div className="md:col-span-8">
            <SectionTitle id="story-cta" tone="dark" className="max-w-[22ch]">
              A free skin check, in the GlowVai app.
            </SectionTitle>
            <p className="mt-4 text-white/80 max-w-[52ch]">GLOW VAI Retail, Andhra Pradesh, India.</p>
          </div>
          <div className="md:col-span-4 flex flex-col gap-3">
            <Link href="/face-analysis" className="gv-scanring inline-flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-full bg-white px-7 text-[1.0625rem] font-semibold text-ink transition-colors hover:bg-paper focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-white">
              <ScanLine className="h-5 w-5" aria-hidden="true" />
              <span>Skin scan in our app</span>
            </Link>
            <Link href="/shop" className="inline-flex min-h-11 items-center justify-center text-white underline underline-offset-[5px] font-medium rounded-full focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-white">
              Explore skincare products
            </Link>
          </div>
        </div>
      </Section>
    </div>
  );
}
