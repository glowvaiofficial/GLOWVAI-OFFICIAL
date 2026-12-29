import React from "react";
import { Art, Border, Brush, Closing } from "@/components/art/art";
import { Team } from "@/components/art/Team";
import { siteConfig } from "@/config/site";
import { pageMeta } from "@/lib/seo/page-meta";

export const metadata = pageMeta("/about", "About", "The story of Glowvai: three founders building honest skincare from Vijayawada, Andhra Pradesh.");

const notes = [
  { when: "18 February 2025", note: "Two friends, one long conversation about skincare.", text: "Sardar visited Rehmit. By the end of that week they had the first shape of Glowvai." },
  { when: "March 2025", note: "Ask first. Build later.", text: "They spoke with people about what they buy for their skin, and why so much of it ends up unused." },
  { when: "1 January 2026", note: "It works!", text: "The first version went live, with a face scan." },
  { when: "15 September 2026", note: "Now we are three.", text: "Satvik joined as co-founder and began building the app, the scan and the delivery system." },
  { when: "Today", note: "Small, careful, open to being told we are wrong.", text: "The app is in closed testing. We are getting it right in Vijayawada before we go anywhere else." },
];

export default function AboutPage() {
  return (
    <>
      <section aria-labelledby="about-title" className="a-sec-tight">
        <div className="gv-page">
          <h1 id="about-title" className="a-h1 max-w-[15ch]">Made by the Krishna, in Vijayawada</h1>
          <Art name="barrage" priority sizes="(max-width: 1200px) 94vw, 1136px" className="mt-8" />
          <p className="a-note a-grey">The Prakasam Barrage, a short ride from where we work.</p>
        </div>
      </section>
      <section aria-labelledby="why-title" className="a-sec a-mist">
        <div className="gv-page a-pair !items-start">
          <h2 id="why-title" className="a-h2">Why we started</h2>
          <div className="a-stack a-lead">
            <p>Most of us have a drawer of creams that did not work. Nobody asked about our skin before selling them.</p>
            <p>We wanted a shop that looks first, then suggests. And one that gives the money back when a product causes a reaction.</p>
          </div>
        </div>
      </section>
      <section aria-labelledby="notes-title" className="a-sec">
        <div className="gv-page">
          <h2 id="notes-title" className="a-h2">From our notebook</h2>
          <Brush />
          <ol className="mt-12">
            {notes.map((n, i) => (
              <li key={n.when} className={`mb-12 max-w-[34rem] ${["", "md:ml-[38%]", "md:ml-[12%]", "md:ml-[46%]", "md:ml-[20%]"][i]}`}>
                <p className="a-small a-grey">{n.when}</p>
                <p className="a-note a-blue !text-[1.6rem] mt-1">{n.note}</p>
                <p className="mt-2">{n.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
      <Border />
      <section aria-labelledby="team-title" className="a-sec">
        <div className="gv-page">
          <h2 id="team-title" className="a-h2">Who we are</h2>
          <Team />
          <p className="a-lead mt-12">Write to any of us at <a className="a-link" href={`mailto:${siteConfig.foundersEmail}`}>{siteConfig.foundersEmail}</a>.</p>
        </div>
      </section>
      <Closing id="end-title" title="Be one of the first." text="Early users decide what we fix next." from="about_end" />
    </>
  );
}
