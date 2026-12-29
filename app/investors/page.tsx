import React from "react";
import { Art, Border, Brush } from "@/components/art/art";
import { Team } from "@/components/art/Team";
import { siteConfig } from "@/config/site";
import { pageMeta } from "@/lib/seo/page-meta";

export const metadata = pageMeta("/investors", "Investors", "Glowvai is building a scan, refund and 30-minute delivery model for skincare, starting in Vijayawada. What it is, how it works and where it stands.");

const model = [
  { title: "The scan", text: "A skin check that runs on the customer's own phone. It gives people a reason to choose one product over another." },
  { title: "Local stores", text: "Partner stores keep the stock. We do not run a warehouse." },
  { title: "30-minute delivery", text: "The order goes to a store near the customer and a rider brings it." },
  { title: "The refund", text: "If a product causes a reaction, the customer gets the money back. That makes a first order easier." },
];
const progress = [
  ["February 2025", "The idea, from a conversation between two friends."],
  ["January 2026", "First version of the face scan went live."],
  ["December 2026", "The Android app is in closed testing on Google Play."],
  ["December 2026", "The store app, the rider app and our own admin system are built and in use for test orders."],
];

export default function InvestorsPage() {
  const mail = `mailto:${siteConfig.foundersEmail}?subject=${encodeURIComponent("Investing in Glowvai")}`;
  return (
    <>
      <section aria-labelledby="inv-title" className="a-sec-tight">
        <div className="gv-page">
          <h1 id="inv-title" className="a-h1 max-w-[16ch]">One city first. Then the state. Then the country.</h1>
          <Brush />
          <div className="a-map mt-8">
            <Art name="map" priority sizes="(max-width: 1200px) 94vw, 1136px" />
            <span style={{ left: "13%", top: "35%" }}>India</span>
            <span style={{ left: "77%", top: "56%" }}>Andhra Pradesh</span>
            <span style={{ left: "70%", top: "31%" }} className="a-blue">Vijayawada</span>
          </div>
          <p className="a-small a-grey mt-3">An artist&apos;s sketch, not to scale. We are open in Vijayawada only. The rest is where we want to go.</p>
        </div>
      </section>

      <Border />
      <section aria-labelledby="problem-title" className="a-sec">
        <div className="gv-page a-pair !items-start">
          <h2 id="problem-title" className="a-h2">People buy skincare by guessing.</h2>
          <div className="a-stack a-lead">
            <p>They follow an advert, a friend or a shop assistant. When it does not suit their skin, the money is gone and the bottle sits on a shelf.</p>
            <p>Glowvai lets them look at their own skin first, buy what fits, and get their money back if it causes a reaction.</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="model-title" className="a-sec a-mist">
        <div className="gv-page a-pair !items-start">
          <div><h2 id="model-title" className="a-h2">The model</h2><Brush /><p className="a-lead mt-7">Stores sell more without building their own delivery. We earn a share of each sale.</p><Art name="shops" className="mt-8" /></div>
          <ol className="a-steps">{model.map((m) => <li key={m.title}><div><h3 className="a-h3">{m.title}</h3><p className="mt-2">{m.text}</p></div></li>)}</ol>
        </div>
      </section>

      <section aria-labelledby="progress-title" className="a-sec">
        <div className="gv-page a-pair !items-start">
          <h2 id="progress-title" className="a-h2">Where we are today</h2>
          <dl className="a-facts">{progress.map(([when, what]) => <div key={what}><dt>{when}</dt><dd>{what}</dd></div>)}</dl>
        </div>
      </section>

      <Border />
      <section aria-labelledby="team-title" className="a-sec">
        <div className="gv-page"><h2 id="team-title" className="a-h2">The three of us</h2><Team /></div>
      </section>

      <section aria-labelledby="talk-title" className="a-sec a-mist">
        <div className="gv-page a-pair">
          <div>
            <h2 id="talk-title" className="a-h2">Talk to the founders</h2>
            <p className="a-lead mt-5">Ask us for the numbers, the plan or a look at the app. We answer ourselves.</p>
            <div className="a-actions"><a href={mail} className="a-btn">Write to the founders</a><a href={mail} className="a-link">{siteConfig.foundersEmail}</a></div>
          </div>
          <Art name="letter" />
        </div>
      </section>
    </>
  );
}
