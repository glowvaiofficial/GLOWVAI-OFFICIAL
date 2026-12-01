import React from "react";
import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { Section, SectionTitle, RingNode, ArtSlot } from "./shared";
import { assetConfig } from "@/config/assets";
import { HOME_ART } from "@/config/hero-art";
import { getAssetPath } from "@/lib/utils";
import { founders, timeline, promises, storyParagraphs, storyQuote, referralStrip } from "@/config/home-content";

const founderCards = founders.map((f) => ({ ...f, src: assetConfig.story[f.photo].src }));

// The story: one pull-line, the lab picture, the founders, and the dates as beads on one thread.
export function StorySection() {
  return (
    <Section id="story" labelledBy="story-title">
      <SectionTitle id="story-title" className="max-w-[20ch]">
        Skincare shopping should not be guesswork.
      </SectionTitle>

      <blockquote className="mt-10 max-w-[24ch] border-l-[3px] border-brand pl-6 font-display text-[clamp(1.75rem,1.2rem+2.6vw,3.25rem)] font-medium leading-[1.1] tracking-[-0.025em] text-ink sm:max-w-[26ch] sm:pl-10 lg:mt-14">
        &ldquo;{storyQuote}&rdquo;
      </blockquote>

      <div className="mt-14 grid grid-cols-1 gap-x-12 gap-y-12 lg:mt-20 lg:grid-cols-12">
        <div className="max-w-[62ch] space-y-5 text-[1.0625rem] leading-[1.6] text-ink-muted lg:col-span-6">
          <ArtSlot art={HOME_ART.storyLab} sizes="(max-width: 1024px) 100vw, 560px" className="gv-ring-soft mb-6 aspect-[16/9] w-full rounded-[28px]" />
          {storyParagraphs.map((p) => (
            <p key={p}>{p}</p>
          ))}
          <ButtonLink href="/our-story" variant="outline" size="md" className="mt-2 rounded-full">
            <span>Read our full story</span>
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </ButtonLink>
        </div>

        <ul className="flex flex-col gap-3 lg:col-span-5 lg:col-start-8">
          {founderCards.map((f) => (
            <li key={f.name} className="flex items-center gap-5 rounded-[28px] bg-white/90 p-4 shadow-card">
              <div className="gv-ring-soft relative h-[72px] w-[72px] shrink-0 overflow-hidden rounded-full bg-paper-deep">
                <Image src={getAssetPath(f.src)} alt={`Photo of ${f.name}, ${f.role}`} fill sizes="72px" className={`object-cover ${f.position}`} />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-xl font-semibold leading-tight text-ink">{f.name}</h3>
                <p className="text-[15px] text-ink-muted">{f.role}</p>
                {f.bio ? <p className="text-sm text-ink-light">{f.bio}</p> : null}
              </div>
            </li>
          ))}
        </ul>
      </div>

      <ol className="relative mt-16 grid grid-cols-1 gap-x-6 gap-y-8 md:grid-cols-4">
        <span aria-hidden="true" className="gv-hairline absolute left-[18px] top-[18px] hidden h-px w-[calc(100%-36px)] md:block" />
        {timeline.map((t, i) => (
          <li key={i} className="relative flex gap-4 md:block">
            <RingNode className="relative bg-paper">{i + 1}</RingNode>
            <div className="md:mt-4">
              <p className="font-mono text-xs uppercase tracking-[0.12em] text-ink-light">
                <time dateTime={t.iso}>{t.date}</time>
              </p>
              <h3 className="mt-1 font-display text-base font-semibold leading-snug text-ink">{t.title}</h3>
            </div>
          </li>
        ))}
      </ol>
    </Section>
  );
}

// Trust: only promises the site already makes elsewhere (config/home-content.ts), set as four rings.
export function PromisesSection() {
  return (
    <Section id="promises" tone="deep" labelledBy="promises-title" pad="tight">
      <SectionTitle id="promises-title" className="mb-10">
        Plain skincare. Plain promises.
      </SectionTitle>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {promises.map((p) => (
          <li key={p.n} className="gv-lift rounded-[28px] bg-white/90 p-6 shadow-card">
            <RingNode className="h-11 w-11 text-sm">{p.n}</RingNode>
            <h3 className="mt-5 font-display text-[clamp(1.25rem,1.1rem+0.8vw,1.5rem)] font-semibold text-ink">{p.title}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">{p.body}</p>
          </li>
        ))}
      </ul>

      <div className="mt-6 grid grid-cols-1 items-center gap-6 rounded-[28px] bg-white/90 p-5 shadow-card sm:p-6 md:grid-cols-12">
        <div className="gv-ring relative h-24 w-24 overflow-hidden rounded-full bg-paper md:col-span-2 md:justify-self-center">
          <Image
            src={getAssetPath("/images/home-ai/referral_rewards.png")}
            alt="Friends sharing the GLOW VAI referral program"
            fill
            sizes="96px"
            className="object-cover"
          />
        </div>
        <div className="space-y-1.5 md:col-span-7">
          <p className="font-mono text-xs uppercase tracking-[0.12em] text-ink-light">{referralStrip.eyebrow}</p>
          <h3 className="font-display text-2xl font-semibold leading-tight text-ink">{referralStrip.title}</h3>
          <p className="max-w-[62ch] text-ink-muted">{referralStrip.terms}</p>
        </div>
        <div className="md:col-span-3 md:text-right">
          <ButtonLink href="/referral" variant="dark" size="md" className="w-full whitespace-normal rounded-full py-2 text-center md:w-auto">
            <span>{referralStrip.button}</span>
          </ButtonLink>
        </div>
      </div>
    </Section>
  );
}
