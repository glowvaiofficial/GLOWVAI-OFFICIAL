import React from "react";
import { PageTop } from "@/components/art/art";
import { emailFor } from "@/config/emails";
import { phoneHref, siteConfig } from "@/config/site";
import { pageMeta } from "@/lib/seo/page-meta";

export const metadata = pageMeta("/grievance", "Grievance officer", "How to make a formal complaint to Glowvai, under the Consumer Protection (E-Commerce) Rules, 2020 and the DPDP Act, 2023.");

export default function GrievancePage() {
  const mail = emailFor("grievance");
  const facts: [string, React.ReactNode][] = [
    ["Name", "SK Sardar Musthafa, Grievance Officer and Founder"],
    ["Email", <a key="m" className="a-link" href={`mailto:${mail}`}>{mail}</a>],
    ["Phone and WhatsApp", <a key="p" className="a-link" href={phoneHref}>{siteConfig.phone}</a>],
    ["Address", `${siteConfig.legalName}, ${siteConfig.address}, India`],
    ["Hours", "Monday to Saturday, 10 am to 6 pm"],
    ["First reply", "Within 48 hours, with a reference number"],
    ["Answer", "As soon as we can, and within 30 days at most. For personal data requests the legal limit is 90 days."],
  ];
  return (
    <>
      <PageTop id="grv-title" title="Something went wrong?" lead="If our support team could not settle it, write to our grievance officer. This covers orders, refunds and your personal data." art="letter">
        <div className="a-actions"><a href={`mailto:${mail}?subject=${encodeURIComponent("Formal complaint")}`} className="a-btn">Write to the officer</a></div>
      </PageTop>
      <section id="officer" aria-labelledby="officer-title" className="a-sec a-mist">
        <div className="gv-page a-pair !items-start">
          <div className="a-stack">
            <h2 id="officer-title" className="a-h2">Grievance officer</h2>
            <p>Appointed under the Consumer Protection (E-Commerce) Rules, 2020 and the Digital Personal Data Protection Act, 2023.</p>
          </div>
          <dl className="a-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        </div>
      </section>
      <section id="escalation" aria-labelledby="matrix-title" className="a-sec">
        <div className="gv-page a-pair !items-start">
          <h2 id="matrix-title" className="a-h2">Who to ask, in order</h2>
          <ol className="a-steps">
            <li><div><h3 className="a-h3">Our support team</h3><p className="mt-2">For a late order, a missing item or a question: <a className="a-link" href={`mailto:${siteConfig.supportEmail}`}>{siteConfig.supportEmail}</a> or WhatsApp.</p></div></li>
            <li><div><h3 className="a-h3">The grievance officer</h3><p className="mt-2">If it is not settled after 48 hours, or if it is about your personal data.</p></div></li>
            <li><div><h3 className="a-h3">The authorities</h3><p className="mt-2">If you are still not satisfied, call the National Consumer Helpline on 1915 or go to <a className="a-link" href="https://consumerhelpline.gov.in" target="_blank" rel="noopener noreferrer">consumerhelpline.gov.in</a>.</p></div></li>
          </ol>
        </div>
      </section>
    </>
  );
}
