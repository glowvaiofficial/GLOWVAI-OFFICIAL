import React from 'react';
import { ArrowLeft, ScanFace, ShieldCheck, Truck } from 'lucide-react';
import { BrandLogo } from '../../../shared/BrandLogo';
import { GlowRing } from './GlowRing';
import { CosmeticNote } from './CosmeticNote';
import { ScanDial } from '../../../../components/motion/ScanDial';

interface AuthShellProps {
  children: React.ReactNode;
  footer?: React.ReactNode;
  onBack?: () => void;
  topRight?: React.ReactNode;
}


/** Shared frame for auth screens: optional top bar, scrolling body, sticky footer. Brand panel shows at 1024px+. */
export const AuthShell: React.FC<AuthShellProps> = ({ children, footer, onBack, topRight }) => (
  <section className="gva-shell">
    <aside className="gva-shell-brand" aria-hidden="true" hidden>
      <ScanDial className="gva-dial" />
      <GlowRing size="xl" spin><ScanFace /></GlowRing>
      <span className="gva-shell-wordmark"><BrandLogo height={40} /></span>
      <p className="gva-shell-promise">Your skin, read by AI.</p>
      <p className="gva-shell-copy">AI skin check, skincare and doorstep delivery in one place.</p>
      <ul className="gva-shell-points">
        <li><ScanFace aria-hidden="true" />Skin scan that shows only what it measured</li>
        <li><Truck aria-hidden="true" />Skincare delivered to your door</li>
        <li><ShieldCheck aria-hidden="true" />This website never asks for a face photo</li>
      </ul>
      <CosmeticNote />
    </aside>
    <div className="gva-shell-main">
      {(onBack || topRight) && (
        <header className="gva-top">
          {onBack ? (
            <button type="button" className="gva-iconbtn" onClick={onBack} aria-label="Go back">
              <ArrowLeft aria-hidden="true" />
            </button>
          ) : (
            <span />
          )}
          {topRight}
        </header>
      )}
      <div className="gva-body">{children}</div>
      {footer && <footer className="gva-foot">{footer}</footer>}
    </div>
  </section>
);
