import React from "react";
import type { Metadata } from "next";
import { siteConfig, BRAND_NAME } from "@/config/site";
import { DataRequestForm } from "@/components/privacy/DataRequestForm";
import { DocPage, DocSection, DocList } from "@/components/pages/DocPage";
import { focusRing } from "@/components/home/shared";
import { SITE_URL } from "@/lib/site-url";
import { emailFor } from "@/config/emails";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "Learn how GLOW VAI processes personal data and face scans under the DPDP Act 2023.",
  robots: {
    index: siteConfig.LEGAL_APPROVED,
    follow: true,
  },
  alternates: { canonical: `${SITE_URL}/privacy` },
};

const sections = [
  { id: "fiduciary", title: "1. Who we are" },
  { id: "collect", title: "2. What personal data we collect and why" },
  { id: "photos", title: "3. Face scan and photos" },
  { id: "processors", title: "4. Who else handles your data" },
  { id: "retention", title: "5. How long we keep data" },
  { id: "grievance", title: "6. Grievance officer and contact" },
  { id: "security", title: "7. Security and data breaches" },
  { id: "age", title: "8. Age (18+ only)" },
  { id: "your-rights", title: "9. Your rights and how to use them" },
];

const link = `gv-link-inline text-ink underline underline-offset-4 decoration-ink/30 hover:decoration-ink rounded ${focusRing}`;
const b = (t: string) => <strong className="font-semibold text-ink">{t}</strong>;

export default function PrivacyPage() {
  const grievanceMail = emailFor("grievance");
  return (
    <DocPage
      id="privacy-title"
      eyebrow="Privacy policy"
      title="Privacy policy."
      updated="31 December 2026"
      draft={!siteConfig.LEGAL_APPROVED}
      sections={sections}
    >

      <DocSection id="fiduciary" title={sections[0].title}>
        <p>
          {siteConfig.legalName} (&ldquo;{BRAND_NAME}&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;) runs the {BRAND_NAME} website and the {BRAND_NAME} mobile app (Android). Under India&apos;s Digital Personal Data Protection Act, 2023 (DPDP Act) we are the Data Fiduciary for the personal data described here. This page is the notice we give you before you use the service. It applies to the website, the customer app, and the delivery of your orders.
        </p>
      </DocSection>

      <DocSection id="collect" title={sections[1].title}>
        <p>We collect only what each feature needs. You can use the app without giving data we do not need for what you ask us to do.</p>
        <DocList
          items={[
            <>{b("Mobile number")}: to sign you in with a one-time code, send order updates and let your delivery partner reach you about your delivery.</>,
            <>{b("Name and email (optional)")}, {b("age range and gender (optional)")}, {b("birthday, day and month only (optional)")}: to set up your profile, send receipts, personalise suggestions and wish you on your birthday.</>,
            <>{b("Delivery addresses and location")}: the addresses you save, and your phone&apos;s location only when you tap &ldquo;use my location&rdquo; or place a pin on the map, to find your address and check we can deliver. While your order is out for delivery, you see the rider&apos;s location; we do not track your location in the background. For beauty tips we use the first digits of your saved pincode to choose a message that suits the weather in your town.</>,
            <>{b("Orders and payments")}: items, amounts, coupons, coins, delivery status, returns, claims and invoices. Coins are earned from your orders and can only be used to pay for products; you cannot buy or deposit coins. Card, UPI and bank details are entered with our payment provider (Razorpay) and are not stored by us; we keep the payment reference and status. Cash on delivery orders store only the order.</>,
            <>{b("Messages")}: the short chat between you and your delivery partner for one order, and the notes you send to support. Product reviews and ratings you write are shown publicly with your first name only. If you report a review or a chat message we store the report (which item, why, when and your account) so our team can look at it; the person you reported is not told who reported them.</>,
            <>{b("Skin scan data")}: skin survey answers, scan scores and, only if you choose, a scan photo (see section 3). Scores and survey answers stay on your account until you delete them or delete your account.</>,
            <>{b("Device and app data")}: a notification (push) token. If you allow notifications on your phone, we send order updates and also beauty tips and offers; you can turn tips and offers off at any time in your phone&apos;s notification settings for GlowVai. We also keep whether you open our tips and offers (to decide how many to send), device model and app version, and a device identifier used to show your signed-in devices and to keep your account secure. Server logs record requests, IP address and errors for security and fault finding. Usage analytics in the app run only if you switch them on in the Privacy centre.</>,
            <>{b("Choices you make")}: your consent records (what you agreed to, when, and which version of this text), marketing and analytics switches, and any deletion or data requests.</>,
            <>{b("Website visitors")}: browser type, IP address, referrer and the pages you view, and your contact details if you fill in a form.</>,
          ]}
        />
        <p>We do not sell personal data. We do not use your data for advertising by other companies. Sponsored items shown in the app are chosen from what is in our catalogue and are labelled &ldquo;Sponsored&rdquo;.</p>
      </DocSection>

      <DocSection id="photos" title={sections[2].title}>
        <p>
          You need to sign in to use the face scan. It uses your camera only while you scan: the front one, or the back one if you switch to it. The photo is analysed {b("on your phone")}; it is not sent to any outside AI service. We do not identify you or match your face to anyone, and the result is an estimate of visible skin features, {b("not a medical test or diagnosis")}.
        </p>
        <p>
          Your original photo is deleted from your phone shortly after analysis. If you tick the optional box &ldquo;Keep my scan photos on this phone&rdquo;, a small copy stays inside the app on your phone so you can compare your scans. That copy is not uploaded, and it is deleted when you delete it in Skin history, turn the choice off or sign out. No photo leaves your phone unless you tick the separate, optional box &ldquo;Save my scan to help improve GlowVai&rdquo;. If you tick it, a small compressed copy of the photo and its result are saved to our secure cloud storage, linked to your account, to improve the scan model. That one consent covers both saving the photo and using it to improve the model; without it we do neither. The copy is {b("deleted automatically after 90 days")}, or sooner if you ask. Deletion runs automatically and can take up to a few days after day 90. You can delete an uploaded scan yourself in the app, under Scan history, and you can withdraw this consent at any time. We never sell or share face data, and never use it for advertising.
        </p>
        <p>
          If you join the Glowvai Refund Program for an order, the app asks you to record a short daily video without sound, a before and an after photo, and photos of your skin if you report a reaction. These are uploaded to private, encrypted storage. Only our review team, and a dermatologist we ask for an opinion, can open them, and only after you file a claim. We compare them by eye; no software matches your face. They are {b("deleted automatically a few days after the program ends or your claim is closed")}; the app shows the exact date. We also keep a one-way code of your phone number and device, so the program is used once. You agree to this when you join, and joining is your choice.
        </p>
      </DocSection>

      <DocSection id="processors" title={sections[3].title}>
        <p>We use other companies (Data Processors) only to run the service, under written terms that require them to protect your data:</p>
        <DocList
          items={[
            <>{b("Google (Firebase and Google Cloud)")}: sign-in and one-time codes by SMS, database, file storage, push notifications, and Google Maps for addresses and live tracking.</>,
            <>{b("Razorpay")}: online payments and refunds.</>,
            <>{b("Resend")}: sends our emails, such as receipts and account emails.</>,
            <>{b("httpSMS")}: sends one-time codes and order text messages through our SMS gateway.</>,
            <>{b("Google Analytics")} (website only): measures how the website is used, and only after you accept analytics cookies.</>,
            <>{b("Vercel")}: hosting of the website and our servers.</>,
            <>{b("MET Norway")}: gives us the weather forecast for a town. It receives only the position of the town, nothing about you.</>,
            <>{b("Delivery partners and stores")}: the store that packs your order sees the items, and the rider sees your name, delivery address and delivery instructions, and can contact you about the delivery. They get no more than needed to deliver.</>,
            <>{b("Government and courts")}: we share data only when a law or a lawful order requires it.</>,
          ]}
        />
        <p>Some of these providers process data on servers outside India. We transfer data only as the DPDP Act and Rules allow.</p>
      </DocSection>

      <DocSection id="retention" title={sections[4].title}>
        <DocList
          items={[
            <>{b("Uploaded scan photos (only if you opted in)")}: deleted after 90 days.</>,
            <>{b("Refund Program videos and photos (only if you joined)")}: deleted a few days after the program ends or the claim is closed. The app shows the date.</>,
            <>{b("Order, payment and invoice records")}: kept for as long as tax, consumer and accounting laws require, and in any case at least one year after the order, even if you delete your account.</>,
            <>{b("Account and profile data")}: kept while your account is active, and deleted when you ask us to delete your account. We do not keep it longer than needed once it is no longer in use.</>,
            <>{b("Security and access logs")}: kept only as long as needed to keep the service secure and as the law requires.</>,
            <>{b("Website leads and contact details")}: kept only as long as needed for the reason you contacted us, or until you withdraw consent.</>,
            <>{b("Marketing list")}: until you unsubscribe or ask us to delete it.</>,
          ]}
        />
        <p>When you delete your account we remove your profile, addresses, scan data, saved items and devices. We keep only the records we are required by law to keep, as listed above, and then erase them.</p>
      </DocSection>

      <DocSection id="grievance" title={sections[5].title}>
        <p>For questions about how we handle your data, to use your rights, or to complain, contact our Grievance Officer and data protection contact:</p>
        <dl className="border-t border-ink/15">
          {[
            ["Name", "SK Sardar Musthafa, Grievance Officer"],
            ["Email", <a key="e" href={`mailto:${grievanceMail}`} className={link}>{grievanceMail}</a>],
            ["Address", `${siteConfig.legalName}, ${siteConfig.address}`],
            ["Response time", "We acknowledge within 48 hours and resolve as quickly as we can, within the 90-day legal limit."],
          ].map(([k, v]) => (
            <div key={String(k)} className="grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-x-6 border-b border-ink/15">
              <dt className="py-3 font-semibold text-ink">{k}</dt>
              <dd className="py-3">{v}</dd>
            </div>
          ))}
        </dl>
        <p>To complain about a review or a chat message, use the Report button next to it in the app; our team reviews reports.</p>
        <p>If you are not satisfied with our reply, you may complain to the Data Protection Board of India once it is operating.</p>
      </DocSection>

      <DocSection id="security" title={sections[6].title}>
        <p>
          Data is encrypted in transit (HTTPS). Access to personal data is limited to people who need it and is logged. Our servers use rate limits and access rules, and we keep backups. The app keeps a sign-in session on your phone and does not store payment card details.
        </p>
        <p>
          If a breach affects your personal data we will tell you without delay, in the app or by message, what happened, what it may mean for you, what we are doing and what you can do, with a contact person. We will also report it to the Data Protection Board as the law requires.
        </p>
      </DocSection>

      <DocSection id="age" title={sections[7].title}>
        <p>{BRAND_NAME} accounts, purchases and the face scan are for people aged 18 or older. You confirm this when you sign in. We do not knowingly collect personal data of anyone under 18. If you believe a child has an account, write to the Grievance Officer and we will delete it.</p>
      </DocSection>

      <DocSection id="your-rights" title={sections[8].title}>
        <p>You can ask us to show what data we hold about you, correct it, delete it, or withdraw a consent. You can also name another person to act for you if you cannot. Withdrawing consent is as easy as giving it.</p>
        <DocList
          items={[
            <>{b("In the app")}: Settings, Privacy centre: download your data and delete your account. Beauty tips and offers stop in your phone&apos;s notification settings for GlowVai.</>,
            <>{b("On the web")}: use the form below, or see <a href="/delete-account" className={link}>how to delete your account</a>.</>,
            <>{b("By email")}: write to <a href={`mailto:${grievanceMail}`} className={link}>{grievanceMail}</a> from your registered email, or from your registered number by WhatsApp, and tell us your mobile number so we can find your account.</>,
          ]}
        />
        <DataRequestForm />
      </DocSection>
    </DocPage>
  );
}
