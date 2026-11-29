import React from 'react';
import { ScanFace, ShieldCheck, Sparkles, Truck } from 'lucide-react';
import { BrandLogo } from '../../shared/BrandLogo';
import { GlowRing } from './components/GlowRing';
import '../../responsive/entry-scan.css';

const benefits = [
  { id: 'analysis', label: 'AI Face Analysis', icon: <ScanFace aria-hidden="true" /> },
  { id: 'recommendations', label: 'Personalized Recommendations', icon: <Sparkles aria-hidden="true" /> },
  { id: 'delivery', label: 'Quick Delivery', icon: <Truck aria-hidden="true" /> },
  { id: 'insurance', label: 'Beauty Insurance', icon: <ShieldCheck aria-hidden="true" /> },
];

// The brand panel at the top of the sign-in screens (phone, code and details).
export const SignInHero: React.FC = () => (
  <section className="gva-sign-hero" aria-label="Glowvai benefits">
    <span className="gva-halo gva-halo-3" aria-hidden="true" />
    <span className="gva-halo gva-halo-2" aria-hidden="true" />
    <GlowRing size="lg" spin><ScanFace /></GlowRing>

    <div className="gva-sign-brand">
      <BrandLogo height={34} />
      <p>The Beauty Destination<br />for Every Indian</p>
      <p className="gva-eyebrow">Your skin, read by AI</p>
    </div>

    <ul className="gva-points">
      <li><ScanFace aria-hidden="true" />Skin scan that shows only what it measured</li>
      <li><Truck aria-hidden="true" />Skincare delivered to your door</li>
      <li><ShieldCheck aria-hidden="true" />Your photo is used only for your assessment</li>
    </ul>

    <ul className="gva-benefits">
      {benefits.map((benefit) => (
        <li className="gva-benefit" key={benefit.id}>
          {benefit.icon}
          <span>{benefit.label}</span>
        </li>
      ))}
    </ul>
  </section>
);
