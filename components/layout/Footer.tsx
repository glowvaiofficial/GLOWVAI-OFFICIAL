import React from "react";
import Link from "next/link";
import Image from "next/image";
import { footerLinks } from "@/config/nav";
import { phoneHref, siteConfig, whatsappHref } from "@/config/site";
import { MEDICAL_NOTE } from "@/config/privacy-copy";
import { CookieSettingsButton } from "@/components/consent/CookieNotice";

const columns = [
  { title: "Glowvai", links: footerLinks.explore },
  { title: "Help", links: [...footerLinks.help, ...footerLinks.policies.filter((l) => l.href !== "/refund-policy")].filter((l) => l.href !== "/contact") },
  { title: "Policies", links: [...footerLinks.legal, ...footerLinks.policies.filter((l) => l.href === "/refund-policy")] },
];

export function Footer() {
  const { instagram, twitter, linkedin } = siteConfig.socials;
  return (
    <footer className="a-foot">
      <div className="gv-page">
        <div className="a-foot-grid">
          <div>
            <Image src="/brand/glowvai-wordmark-white.png" alt="Glowvai" width={150} height={40} />
            <ul className="mt-6">
              <li>Phone: <a href={phoneHref}>{siteConfig.phone}</a></li>
              <li>WhatsApp: <a href={whatsappHref()} target="_blank" rel="noopener noreferrer">{siteConfig.phone}</a></li>
              <li><a href={`mailto:${siteConfig.supportEmail}`}>{siteConfig.supportEmail}</a></li>
              <li>Founders: <a href={`mailto:${siteConfig.foundersEmail}`}>{siteConfig.foundersEmail}</a></li>
              <li className="py-2">{siteConfig.city}</li>
            </ul>
            <p className="mt-2 flex flex-wrap gap-x-6">
              {[["Instagram", instagram], ["X", twitter], ["LinkedIn", linkedin]].map(([name, href]) => href && <a key={name} href={href} target="_blank" rel="me noopener noreferrer">{name}</a>)}
            </p>
          </div>
          {columns.map((c) => (
            <nav key={c.title} aria-label={c.title}>
              <h2>{c.title}</h2>
              <ul>{c.links.map((l) => <li key={l.href}><Link href={l.href}>{l.title}</Link></li>)}</ul>
            </nav>
          ))}
        </div>
        <div className="a-foot-end">
          <p>&copy; {new Date().getFullYear()} {siteConfig.legalName}</p>
          <p>{MEDICAL_NOTE}</p>
          <CookieSettingsButton />
          <a href="https://net-quora-x-agency.vercel.app/" target="_blank" rel="noopener noreferrer" className="a-credit">NetquoraX Technologies</a>
        </div>
      </div>
    </footer>
  );
}
