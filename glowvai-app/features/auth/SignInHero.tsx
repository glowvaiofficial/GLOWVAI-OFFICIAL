import React from 'react';
import { ScanFace, ShieldCheck, Sparkles, Truck } from 'lucide-react';
import { BrandLogo } from '../../shared/BrandLogo';
import { GlowRing } from './components/GlowRing';
import { CosmeticNote } from './components/CosmeticNote';
import { ScanDial } from '../../../components/motion/ScanDial';
import '../../responsive/entry-scan.css';

const benefits = [
  { id: 'analysis', label: 'Skin scan in the mobile app', icon: <ScanFace aria-hidden="true" /> },
  { id: 'recommendations', label: 'Personalized Recommendations', icon: <Sparkles aria-hidden="true" /> },
  { id: 'delivery', label: 'Doorstep Delivery', icon: <Truck aria-hidden="true" /> },
];

// The brand panel at the top of the sign-in screens (phone, code and details).
export const SignInHero: React.FC = () => (
  <section className="gva-sign-hero" aria-label="Glowvai benefits">
    <ScanDial className="gva-dial" />
    <GlowRing size="lg" spin><ScanFace /></GlowRing>

    <div className="gva-sign-brand">
      <BrandLogo height={34} />
      <p>The Beauty Destination<br />for Every Indian</p>
      <p className="gva-eyebrow">Skin-first beauty</p>
    </div>

    <ul className="gva-points">
      <li><ScanFace aria-hidden="true" />Skin scan is in the GlowVai mobile app</li>
      <li><Truck aria-hidden="true" />Skincare delivered to your door</li>
      <li><ShieldCheck aria-hidden="true" />This website never asks for a face photo</li>
    </ul>

    <ul className="gva-benefits">
      {benefits.map((benefit) => (
        <li className="gva-benefit" key={benefit.id}>
          {benefit.icon}
          <span>{benefit.label}</span>
        </li>
      ))}
    </ul>

    <CosmeticNote />
  </section>
);
