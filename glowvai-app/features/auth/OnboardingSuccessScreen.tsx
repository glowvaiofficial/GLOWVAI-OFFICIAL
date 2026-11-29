import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { useApp } from '../../context/useApp';
import { getCurrentUser } from '../../core/services/authService';
import { safeHapticImpact } from '../../core/utils/haptics';
import { storage } from '../../core/utils/storage';
import { GlowRing } from './components/GlowRing';

const AUTO_NAVIGATE_MS = 2000;

export const OnboardingSuccessScreen: React.FC = () => {
  const { navigate } = useApp();
  const [userName, setUserName] = useState('');

  useEffect(() => {
    // Kept on this device only. The account is marked as onboarded on the server when the "Your details" step saves.
    void storage.setItem('glowvai_onboarding_completed', 'true');

    const user = getCurrentUser();
    if (user?.displayName) {
      setUserName(user.displayName.split(' ')[0] || '');
    }

    const timer = window.setTimeout(() => navigate('shop-home'), AUTO_NAVIGATE_MS);
    return () => window.clearTimeout(timer);
  }, []);

  const handleExplore = () => {
    safeHapticImpact();
    navigate('shop-home');
  };

  return (
    <section className="gva-success">
      <span className="gva-success-art" aria-hidden="true">
        <span className="gva-halo gva-halo-3" />
        <span className="gva-halo gva-halo-2" />
        <GlowRing size="xl"><Check /></GlowRing>
      </span>
      <h1 className="gva-title">
        {userName ? `Welcome to GlowVAI, ${userName}!` : 'Welcome to GlowVAI!'}
      </h1>
      <p className="gva-subtitle">
        Your profile is set up. Explore products picked for you based on your skin check.
      </p>

      <div className="gva-success-foot">
        <p className="gva-hint">Taking you to the shop…</p>
        <button type="button" className="gva-btn gva-btn-primary" onClick={handleExplore}>
          Explore Products
        </button>
        <div className="gva-countdown" aria-hidden="true">
          <span />
        </div>
      </div>
    </section>
  );
};
