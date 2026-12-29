import React from "react";
import Link from "next/link";
import { PageTop } from "@/components/art/art";
import { EnquiryForm } from "@/components/art/EnquiryForm";
import { phoneHref, siteConfig, whatsappHref } from "@/config/site";
import { pageMeta } from "@/lib/seo/page-meta";

export const metadata = pageMeta("/contact", "Contact", "Call, WhatsApp or email Glowvai in Vijayawada, Andhra Pradesh.");

export default function ContactPage() {
  const { phone, supportEmail, foundersEmail, city, legalName, address } = siteConfig;
  return (
    <>
      <PageTop id="contact-title" title="Write to us" lead="A person reads every message." art="letter" />
      <section aria-label="Contact details and form" className="a-sec a-mist">
        <div className="gv-page a-pair !items-start">
          <dl className="a-facts">
            <div><dt>Phone</dt><dd><a className="a-link" href={phoneHref}>{phone}</a></dd></div>
            <div><dt>WhatsApp</dt><dd><a className="a-link" href={whatsappHref()} target="_blank" rel="noopener noreferrer">{phone}</a></dd></div>
            <div><dt>Customers and partners</dt><dd><a className="a-link" href={`mailto:${supportEmail}`}>{supportEmail}</a></dd></div>
            <div><dt>Investors and founders</dt><dd><a className="a-link" href={`mailto:${foundersEmail}`}>{foundersEmail}</a></dd></div>
            <div><dt>City</dt><dd>{city}</dd></div>
            <div><dt>Registered address</dt><dd>{legalName}, {address}</dd></div>
            <div><dt>Complaints</dt><dd><Link className="a-link" href="/grievance">Grievance officer</Link></dd></div>
          </dl>
          <div><h2 className="a-h2 mb-8">Send a message</h2><EnquiryForm kind="contact" /></div>
        </div>
      </section>
    </>
  );
}
