import React from "react";
import Link from "next/link";
import { DocList, DocPage, DocSection } from "@/components/pages/DocPage";
import { phoneHref, siteConfig, whatsappHref } from "@/config/site";
import { pageMeta } from "@/lib/seo/page-meta";

export const metadata = pageMeta("/refund-policy", "Refund and cancellation policy", "When you can cancel an order, what you can return, and how and when your money comes back.");

const sections = [
  { id: "cancel", title: "1. Cancelling an order" },
  { id: "covered", title: "2. When you can get a refund" },
  { id: "days", title: "3. How long you have" },
  { id: "not-covered", title: "4. What we cannot take back" },
  { id: "ask", title: "5. How to ask" },
  { id: "money", title: "6. How the money comes back" },
  { id: "disagree", title: "7. If you do not agree with us" },
];

export default function RefundPolicyPage() {
  return (
    <DocPage id="refund-policy-title" eyebrow="Refund policy" title="Refund and cancellation policy" updated="30 December 2026" sections={sections}>
      <DocSection id="cancel" title={sections[0].title}>
        <p>You can cancel an order within 10 minutes of placing it, or at any time before it is sent out. If you already paid, we refund the full amount. We may also cancel an order, for example when no store has the product, and then we refund you in full.</p>
      </DocSection>
      <DocSection id="covered" title={sections[1].title}>
        <DocList items={[
          "The product caused a skin reaction, such as a rash, redness or itching that does not go away. This is our refund program.",
          "It arrived damaged, leaking or expired.",
          "We sent the wrong product, or it is not as described.",
          "You no longer need it and it is still sealed.",
        ]} />
        <p>For a product you have used, at least half of it should be left. This does not apply if it arrived damaged, expired or wrong.</p>
      </DocSection>
      <DocSection id="days" title={sections[2].title}>
        <p>The refund period depends on the product and is counted from the day of delivery. The app shows how long you have for each order. If you are not sure, ask us before you buy.</p>
      </DocSection>
      <DocSection id="not-covered" title={sections[3].title}>
        <DocList items={[
          "Products that are more than half used, unless they arrived damaged, expired or wrong.",
          "Personal hygiene products with a broken seal, such as lip care, unless they arrived damaged or caused a reaction.",
          "Products that were not bought from Glowvai.",
        ]} />
      </DocSection>
      <DocSection id="ask" title={sections[4].title}>
        <p>Open the order in the app and ask for a return. You can also write to us on <a className="a-link" href={whatsappHref("Hi Glowvai, I need help with a refund")} target="_blank" rel="noopener noreferrer">WhatsApp</a>, call <a className="a-link" href={phoneHref}>{siteConfig.phone}</a> or email <a className="a-link" href={`mailto:${siteConfig.supportEmail}`}>{siteConfig.supportEmail}</a> with your order number and what went wrong.</p>
        <p>A person checks your request. If it is approved, a rider collects the product from your address in our delivery area, free of charge.</p>
      </DocSection>
      <DocSection id="money" title={sections[5].title}>
        <p>Once the return is checked and approved, we send the money back the way you paid.</p>
        <DocList items={[
          "UPI, cards and net banking: to the same account. Your bank decides how fast it shows, often 3 to 5 working days.",
          "Cash on delivery: by UPI, to the UPI ID you give us.",
        ]} />
        <p>For a product that was damaged or wrong, you can ask for a replacement instead.</p>
      </DocSection>
      <DocSection id="disagree" title={sections[6].title}>
        <p>Write to our <Link className="a-link" href="/grievance">grievance officer</Link>. You can also call the National Consumer Helpline on 1915. Nothing here takes away your rights under Indian consumer law.</p>
      </DocSection>
    </DocPage>
  );
}
