import React, { useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { BrandLogo } from '../shared/BrandLogo';
import { GlowRing } from '../features/auth/components/GlowRing';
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
      aria-label="glowvai. Always for you. Continue"
    >
      <span className="gva-splash-art" aria-hidden="true">
        <span className="gva-halo gva-halo-3" />
        <span className="gva-halo gva-halo-2" />
        <GlowRing size="xl" spin><BrandLogo height={30} /></GlowRing>
      </span>
      <span className="gva-eyebrow">Your skin, read by AI</span>
      <strong className="gva-splash-line">always for you!!</strong>
    </button>
  );
};
