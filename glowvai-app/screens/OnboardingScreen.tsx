import React, { useEffect, useState } from 'react';
import { ArrowRight, ScanFace, Sparkles, TrendingUp } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { browserStore, dismissQuiz } from '../features/shop/lib/firstVisit';
import { BrandLogo } from '../shared/BrandLogo';
import { GlowRing } from '../features/auth/components/GlowRing';
import { CosmeticNote } from '../features/auth/components/CosmeticNote';
import { ScanDial } from '../../components/motion/ScanDial';
import '../responsive/entry-scan.css';

const steps = [
  {
    icon: ScanFace,
    orbit: ['Blemishes', 'Shine', 'Redness'],
    lead: '',
    highlight: 'Know',
    tail: ' your skin.',
    body: 'An AI skin check in the GlowVai app shows what it can see on your skin.',
    action: 'Next',
  },
  {
    icon: Sparkles,
    orbit: ['Cleanse', 'Treat', 'Protect'],
    lead: 'Your',
    highlight: ' glow,',
    tail: ' delivered.',
    body: 'Skincare from our shop, with picks from your skin quiz, delivered to your door.',
    action: 'Next',
  },
  {
    icon: TrendingUp,
    orbit: ['Scan', 'Compare', 'Track'],
    lead: 'Your',
    highlight: ' progress',
    tail: ' matters.',
    body: 'Keep your skin history and compare scans in the app, and get support when you need it.',
    action: 'Start My Glow Journey',
  },
];

export const OnboardingScreen: React.FC = () => {
  const { navigate, accountSignedIn } = useApp();
  const [step, setStep] = useState(0);
  const item = steps[step];

  const advance = () => {
    if (step < steps.length - 1) {
      setStep((value) => value + 1);
      return;
    }
    // The last intro step leads to sign-in. A signed-in account opens the optional skin quiz instead.
    navigate(accountSignedIn ? 'auth-skin-survey' : 'auth-login');
  };

  // The analytics banner would cover the Next button, so it waits (stays hidden) until onboarding is left.
  useEffect(() => {
    document.documentElement.setAttribute('data-gv-onboarding', '1');
    return () => document.documentElement.removeAttribute('data-gv-onboarding');
  }, []);

  const skip = () => {
    dismissQuiz(browserStore());
    navigate('shop-home');
  };

  // Escape does the same as "Skip, show me products", so keyboard users are never stuck on the intro.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') skip();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const Icon = item.icon;

  return (
    <main className="gva-intro" data-step={step}>
      <header className="gva-intro-top">
        <BrandLogo height={26} />
        <p className="v5-onb-count" aria-hidden="true">Step {step + 1} of {steps.length}</p>
      </header>

      <div className="gva-intro-stage" aria-hidden="true">
        <ScanDial className="gva-dial" />
        <GlowRing size="xl" spin className="gva-intro-lens" key={step}><Icon /></GlowRing>
        {item.orbit.map((label, index) => (
          <span key={label} className={`gva-orbit-chip gva-orbit-${index + 1}`}>{label}</span>
        ))}
      </div>

      <section className="gva-intro-sheet">
        <p className="gva-eyebrow">Your skin, read by AI</p>
        <h1 aria-live="polite" className="gva-intro-title">
          {item.lead}<span>{item.highlight}</span>{item.tail}
        </h1>
        <p className="gva-intro-body">{item.body}</p>

        <div role="img" className="gva-dots" aria-label={`Step ${step + 1} of ${steps.length}`}>
          {steps.map((_, index) => <span key={index} aria-hidden="true" className={index === step ? 'is-on' : ''} />)}
        </div>

        <button type="button" className="gva-btn gva-btn-primary onboarding-next" onClick={advance}>
          {item.action}<ArrowRight size={20} />
        </button>
        <button type="button" className="gva-textbtn onboarding-skip" onClick={skip}>
          Skip, show me products
        </button>
        <CosmeticNote />
      </section>
    </main>
  );
};
