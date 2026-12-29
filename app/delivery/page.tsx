import React from "react";
import { Art, Closing, PageTop } from "@/components/art/art";
import { DeliverySection } from "@/components/home/DeliverySection";
import { JsonLd } from "@/components/seo/JsonLd";
import { phoneHref, siteConfig, whatsappHref } from "@/config/site";
import { pageMeta } from "@/lib/seo/page-meta";
import { buildWebPageSchema } from "@/lib/seo/schema/webpage";

const DESC = "A partner store in Vijayawada packs your order and a rider brings it in about 30 minutes in covered areas. Check your pincode.";
export const metadata = pageMeta("/delivery", "Delivery in Vijayawada", DESC);

const steps = [
  { title: "You order in the app", text: "Pick your address and pay online or in cash." },
  { title: "A partner store packs it", text: "One near you that has your products." },
  { title: "A rider brings it", text: "You can follow the rider on the map." },
  { title: "You share your code", text: "Your order page shows a delivery code. Give it to the rider only when the order is in your hands." },
];

export default function DeliveryPage() {
  return (
    <>
      <JsonLd data={{ "@context": "https://schema.org", ...buildWebPageSchema("/delivery", "Delivery in Vijayawada | Glowvai", DESC) }} />
      <PageTop id="delivery-hero" title="At your door in about 30 minutes" lead="In covered areas of Vijayawada. It is an estimate: distance, rain, traffic and stock can change it." art="delivery" />
      <DeliverySection />
      <section id="how" aria-labelledby="pipeline-title" className="a-sec">
        <div className="gv-page a-pair !items-start">
          <div><h2 id="pipeline-title" className="a-h2">From order to door</h2><Art name="shops" className="mt-8" /></div>
          <ol className="a-steps">{steps.map((s) => <li key={s.title}><div><h3 className="a-h3">{s.title}</h3><p className="mt-2">{s.text}</p></div></li>)}</ol>
        </div>
      </section>
      <section aria-labelledby="wait-title" className="a-sec-tight a-mist">
        <div className="gv-page a-stack">
          <h2 id="wait-title" className="a-h2">Waiting for an order?</h2>
          <p className="a-lead">Send your order number on <a className="a-link" href={whatsappHref("Hi Glowvai, I need help with my order")} target="_blank" rel="noopener noreferrer">WhatsApp</a> or call <a className="a-link" href={phoneHref}>{siteConfig.phone}</a>.</p>
        </div>
      </section>
      <Closing id="end-title" title="Live in Vijayawada?" text="Join early access and be one of the first to order." from="delivery_end" />
    </>
  );
}
