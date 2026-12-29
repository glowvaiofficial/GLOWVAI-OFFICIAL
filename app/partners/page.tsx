import React from "react";
import { Art, Border, Brush, PageTop } from "@/components/art/art";
import { EnquiryForm } from "@/components/art/EnquiryForm";
import { pageMeta } from "@/lib/seo/page-meta";

export const metadata = pageMeta("/partners", "Partners", "For distributors, beauty stores and beauty parlours in and around Vijayawada: sell and grow with Glowvai.");

const who = [
  { title: "Stores", text: "Keep your counter as it is. When an order comes, the Glowvai store app rings, you pack it and our rider collects it. You see your stock and your earnings in the same app." },
  { title: "Beauty parlours", text: "Your clients already ask you what to use. Work with us to bring the scan and the right products to them." },
  { title: "Distributors", text: "Bring your brands to the stores and customers on Glowvai, with real MRPs and proper bills." },
];

export default function PartnersPage() {
  return (
    <>
      <PageTop id="partners-title" title="Your shop, a few streets further." lead="We bring local stores, parlours and distributors to people nearby who are looking for skincare." art="shops">
        <div className="a-actions"><a href="#enquiry" className="a-btn">Send an enquiry</a></div>
      </PageTop>
      <Border />
      <section aria-labelledby="who-title" className="a-sec">
        <div className="gv-page a-pair !items-start">
          <div><h2 id="who-title" className="a-h2">Who we work with</h2><Brush /><Art name="parlour" className="mt-8" /></div>
          <ol className="a-steps">{who.map((w) => <li key={w.title}><div><h3 className="a-h3">{w.title}</h3><p className="mt-2">{w.text}</p></div></li>)}</ol>
        </div>
      </section>
      <section id="enquiry" aria-labelledby="enquiry-title" className="a-sec a-mist">
        <div className="gv-page a-pair !items-start">
          <div>
            <h2 id="enquiry-title" className="a-h2">Tell us about your business</h2>
            <p className="a-lead mt-5">Five short answers. We will call you back.</p>
          </div>
          <EnquiryForm kind="partner" />
        </div>
      </section>
    </>
  );
}
