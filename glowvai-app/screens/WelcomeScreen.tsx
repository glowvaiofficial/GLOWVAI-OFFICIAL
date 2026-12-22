import React, { useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { BrandLogo } from '../shared/BrandLogo';
import { GlowRing } from '../features/auth/components/GlowRing';
import { COSMETIC_NOTE } from '../features/auth/components/CosmeticNote';
import { ScanDial } from '../../components/motion/ScanDial';
import '../responsive/entry-scan.css';

export const WelcomeScreen: React.FC = () => {
  const { navigate } = useApp();

  useEffect(() => {
    const timer = window.setTimeout(() => navigate('onboarding'), 2400);
    return () => window.clearTimeout(timer);
  }, [navigate]);

  return (
    <button
      type="button"
      className="gva-splash"
      onClick={() => navigate('onboarding')}
      aria-label="glowvai. Always for you. A cosmetic skin check, not a medical diagnosis. Continue"
    >
      <span className="gva-splash-art" aria-hidden="true">
        <ScanDial className="gva-dial" />
        <GlowRing size="xl" spin><BrandLogo height={30} /></GlowRing>
      </span>
      <span className="gva-eyebrow">Your skin, read by AI</span>
      <strong className="gva-splash-line">always for you!!</strong>
      <span className="gva-cosmetic">{COSMETIC_NOTE}</span>
    </button>
  );
};
