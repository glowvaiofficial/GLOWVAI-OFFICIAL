"use client";

import React, { useState } from "react";
import Image from "next/image";
import { ArrowRight, Car, GraduationCap } from "lucide-react";
import { Section, SectionTitle, focusRing, pillCta, pillGhost } from "@/components/home/shared";
import { Eyebrow, StepNode } from "@/components/pages/kit";
import { ScanDial } from "@/components/motion/ScanDial";

const PER_REFERRAL = 10;
const MILESTONE_AT = 100;
const MILESTONE_BONUS = 1000;

const visuals = [
  { img: "/images/referral/auto_poster.png", alt: "Seatback QR poster inside an auto", title: "Auto seatback QR poster", body: "Mount our QR poster inside your auto. Passengers scan the code to visit GLOW VAI." },
  { img: "/images/referral/upi_payout.png", alt: "UPI settlement", title: "₹10 per verified referral", body: "Paid by UPI to Google Pay or PhonePe once the referral is verified." },
  { img: "/images/referral/campus_ambassador.png", alt: "Student campus QR badge", title: "College QR ID badge", body: "Campus ambassadors share their scan badge with classmates." },
  { img: "/images/referral/whatsapp_share.png", alt: "WhatsApp share link", title: "One-tap WhatsApp invites", body: "Send your personal referral link to friends and groups." },
  { img: "/images/referral/vijayawada_hubs.png", alt: "Vijayawada hub network", title: "Vijayawada hubs", body: "Pick your hub or stand when you register, such as Benz Circle, the Bus Stand or Kanuru." },
  { img: "/images/referral/milestone_bonus.png", alt: "Milestone bonus", title: "₹1,000 milestone bonus", body: "Reach 100 verified referrals in a month and earn an extra ₹1,000." },
];

const rules = [
  { n: "01", t: "Register", b: "Pick Auto Driver or Campus Ambassador and fill a short form." },
  { n: "02", t: "Share", b: "Use your QR code or WhatsApp link. Friends visit GLOW VAI." },
  { n: "03", t: "Earn", b: "Each verified referral adds ₹10. Hit 100 in a month for the bonus." },
];

export function ReferralLanding({
  onDriver,
  onStudent,
  onLogin,
}: {
  onDriver: () => void;
  onStudent: () => void;
  onLogin: () => void;
}) {
  const [n, setN] = useState(60);
  const base = n * PER_REFERRAL;
  const bonus = n >= MILESTONE_AT ? MILESTONE_BONUS : 0;
  const pct = Math.min(100, Math.round((n / MILESTONE_AT) * 100));

  return (
    <div className="bg-paper text-ink">
      <Section pad="md" labelledBy="ref-title" className="gv-hero gv-wash">
        <ScanDial tone="light" className="gv-hero-dial" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-x-12 gap-y-10 items-end">
          <div className="lg:col-span-7">
            <Eyebrow>Partner referral network</Eyebrow>
            <h1
              id="ref-title"
              className="mt-5 font-display font-bold text-[clamp(2.25rem,1.5rem+3.6vw,4.25rem)] leading-[1.04] tracking-[-0.03em]"
            >
              Share GLOW VAI. <span className="text-brand">Get paid.</span>
            </h1>
            <p className="mt-7 text-[clamp(1.125rem,1.05rem+0.4vw,1.3125rem)] leading-[1.5] text-ink-muted max-w-[50ch]">
              Earn ₹{PER_REFERRAL} for every verified referral, plus a ₹{MILESTONE_BONUS.toLocaleString("en-IN")} bonus at {MILESTONE_AT} verified referrals in a month. Paid by UPI.
            </p>
            <div className="mt-9 flex flex-col sm:flex-row sm:items-center gap-4">
              <button type="button" onClick={onDriver} className={`${pillCta} gv-scanring w-full sm:w-auto`}>
                <Car className="h-5 w-5" aria-hidden="true" />
                <span>Join as Auto Driver</span>
              </button>
              <button type="button" onClick={onStudent} className={`${pillGhost} min-h-[52px] w-full px-6 sm:w-auto`}>
                <GraduationCap className="h-5 w-5" aria-hidden="true" />
                <span>Join as Campus Ambassador</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onLogin}
              className={`mt-3 inline-flex min-h-11 items-center gap-2 font-medium underline underline-offset-[5px] decoration-ink/30 hover:decoration-ink rounded ${focusRing}`}
            >
              Already registered? Log in
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Interactive earnings estimate */}
          <div className="gv-pg-card gv-ring-soft p-6 sm:p-8 lg:col-span-5">
            <Eyebrow>Estimate your month</Eyebrow>
            <p className="mt-3 font-display font-bold text-6xl leading-none [font-feature-settings:'tnum']">
              ₹{(base + bonus).toLocaleString("en-IN")}
            </p>
            <p className="mt-2 text-sm text-ink-muted">
              {n} verified referral{n === 1 ? "" : "s"} × ₹{PER_REFERRAL}
              {bonus ? ` + ₹${MILESTONE_BONUS.toLocaleString("en-IN")} bonus` : ""}
            </p>
            <label htmlFor="ref-count" className="mt-6 block text-sm font-semibold">
              Verified referrals in a month
            </label>
            <input
              id="ref-count"
              type="range"
              min={0}
              max={200}
              step={5}
              value={n}
              onChange={(e) => setN(Number(e.target.value))}
              className={`mt-1 h-11 w-full cursor-pointer accent-[#0057FB] rounded ${focusRing}`}
            />
            <div className="mt-4 h-2 rounded-full bg-ink/10 overflow-hidden" role="progressbar" aria-label="Progress to the bonus" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full bg-brand" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-2 text-[13px] text-ink-muted">
              {bonus ? "Bonus reached." : `${MILESTONE_AT - n} more for the ₹${MILESTONE_BONUS.toLocaleString("en-IN")} bonus.`} Example only, not a guarantee.
            </p>
          </div>
        </div>
      </Section>

      <Section tone="deep" pad="tight" labelledBy="ref-how">
        <SectionTitle id="ref-how">Three steps.</SectionTitle>
        <ol className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-x-8 gap-y-8">
          {rules.map((r) => (
            <li key={r.n} className="gv-pg-card gv-lift gv-reveal p-6 sm:p-7">
              <StepNode>{r.n}</StepNode>
              <h3 className="mt-4 font-display text-2xl font-semibold">{r.t}</h3>
              <p className="mt-2 text-ink-muted">{r.b}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section labelledBy="ref-visuals">
        <Eyebrow className="mb-4">How it looks on the ground</Eyebrow>
        <SectionTitle id="ref-visuals" className="max-w-[22ch]">
          Posters, badges and links.
        </SectionTitle>
        <ul className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-10">
          {visuals.map((v, i) => (
            <li key={v.title} className="gv-reveal">
              <div className="gv-ring-soft relative aspect-[4/3] overflow-hidden rounded-[28px] bg-paper-deep">
                <Image src={v.img} alt={v.alt} fill sizes="(max-width: 640px) 100vw, 33vw" className="object-cover" />
              </div>
              <p className="mt-3 font-mono text-xs tracking-[0.12em] text-ink-muted">0{i + 1}</p>
              <h3 className="font-display font-bold text-xl">{v.title}</h3>
              <p className="mt-1 text-[15px] text-ink-muted">{v.body}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section tone="ink" pad="md" labelledBy="ref-join" bleed className="relative isolate overflow-hidden">
        <ScanDial className="gv-band-dial" />
        <div className="gv-page">
        <SectionTitle id="ref-join" tone="dark" className="max-w-[20ch]">
          Ready to become a partner?
        </SectionTitle>
        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-[820px]">
          <button
            type="button"
            onClick={onDriver}
            className="text-left border border-white/30 rounded-[28px] p-6 transition-colors duration-300 hover:bg-white/10 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <Car className="w-6 h-6" aria-hidden="true" />
            <p className="mt-3 font-display font-bold text-2xl">Auto Driver</p>
            <p className="mt-1 text-white/80 text-[15px]">Put our QR poster in your auto.</p>
            <p className="mt-4 inline-flex items-center gap-2 font-semibold underline underline-offset-4">
              Register <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </p>
          </button>
          <button
            type="button"
            onClick={onStudent}
            className="text-left border border-white/30 rounded-[28px] p-6 transition-colors duration-300 hover:bg-white/10 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <GraduationCap className="w-6 h-6" aria-hidden="true" />
            <p className="mt-3 font-display font-bold text-2xl">Campus Ambassador</p>
            <p className="mt-1 text-white/80 text-[15px]">Share your badge on campus.</p>
            <p className="mt-4 inline-flex items-center gap-2 font-semibold underline underline-offset-4">
              Register <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </p>
          </button>
        </div>
        </div>
      </Section>
    </div>
  );
}
