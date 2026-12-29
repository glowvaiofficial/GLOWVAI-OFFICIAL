import React from "react";
import Link from "next/link";
import { Art, Brush, Closing, PageTop } from "@/components/art/art";
import { phoneHref, siteConfig, whatsappHref } from "@/config/site";
import { pageMeta } from "@/lib/seo/page-meta";

export const metadata = pageMeta("/refund-program", "Refund program", "If a product you bought from Glowvai causes a skin reaction, you get your money back. How it works, step by step.");

const steps = [
  { title: "Stop using it", text: "Rinse your skin and leave it alone. If the reaction is strong, see a doctor first. We can wait." },
  { title: "Tell us", text: "Open the order in the app and ask for a return, or send us a WhatsApp message. Say what happened. A photo helps, but it is your choice." },
  { title: "We look at it", text: "A person from our team reads your request, not a machine. We may ask one or two questions." },
  { title: "You get your money back", text: "A rider collects the product. Once it is checked, we refund what you paid for it." },
];

export default function RefundProgramPage() {
  return (
    <>
      <PageTop id="refund-title" title={<>It did not suit you. <span className="a-blue">You do not pay for it.</span></>} lead="If a product you bought from Glowvai causes a reaction, we give your money back. That is the whole idea." art="hand" />

      <section aria-labelledby="steps-title" className="a-sec a-mist">
        <div className="gv-page a-pair !items-start">
          <div><h2 id="steps-title" className="a-h2">How it goes</h2><Brush /></div>
          <ol className="a-steps">
            {steps.map((s) => <li key={s.title}><div><h3 className="a-h3">{s.title}</h3><p className="mt-2">{s.text}</p></div></li>)}
          </ol>
        </div>
      </section>

      <section aria-labelledby="days-title" className="a-sec">
        <div className="gv-page a-pair">
          <div className="a-stack">
            <h2 id="days-title" className="a-h2">How many days do you have?</h2>
            <p className="a-lead">It depends on the product, and it is counted from the day of delivery. The app shows how long you have for each order.</p>
            <p className="a-lead">Want to know before you buy? Ask us and we will tell you.</p>
          </div>
          <Art name="products" />
        </div>
      </section>

      <section aria-labelledby="care-title" className="a-sec a-mist">
        <div className="gv-page a-pair !items-start">
          <h2 id="care-title" className="a-h2">Good to know</h2>
          <ul className="a-list a-lead">
            <li>Try a little behind your ear first and wait 24 hours.</li>
            <li>Keep the bottle. We need to collect what is left of it.</li>
            <li>A damaged, wrong or expired product is covered too.</li>
            <li>The full rules are in our <Link href="/refund-policy" className="a-link">refund and cancellation policy</Link>.</li>
          </ul>
        </div>
      </section>

      <section aria-labelledby="ask-title" className="a-sec">
        <div className="gv-page a-stack">
          <h2 id="ask-title" className="a-h2">Need a refund now?</h2>
          <p className="a-lead">Write to us on <a className="a-link" href={whatsappHref("Hi Glowvai, I need help with a refund")} target="_blank" rel="noopener noreferrer">WhatsApp</a>, call <a className="a-link" href={phoneHref}>{siteConfig.phone}</a> or email <a className="a-link" href={`mailto:${siteConfig.supportEmail}`}>{siteConfig.supportEmail}</a>.</p>
        </div>
      </section>

      <Closing id="end-title" title="Try skincare without the worry." text="Join early access and scan your skin in the app." from="refund_end" />
    </>
  );
}
