import React from 'react';
import { ScanFace, ShoppingBag, Smartphone } from 'lucide-react';
import { useApp } from '../../context/useApp';
import { GlowRing } from '../auth/components/GlowRing';
import { CosmeticNote } from '../auth/components/CosmeticNote';
import { ScanDial } from '../../../components/motion/ScanDial';
import { useHomeDevice, useHomeLayout } from '../shop/lib/useHomeLayout';

// Skin scanning happens only in the GlowVai app. Every website scan entry (header, home, bottom bar, old scan and face
// routes) opens this one screen. It never touches the camera or photo files. Store links come from the admin footer
// settings; none are invented, and with no link set the screen says where to search.
export const ScanInAppScreen: React.FC = () => {
  const { navigate } = useApp();
  const footer = useHomeLayout(useHomeDevice()).footer;
  const stores = [
    { label: 'Google Play', sub: 'Get it on', url: footer.playStoreUrl },
    { label: 'App Store', sub: 'Download on the', url: footer.appStoreUrl },
  ].filter((s) => s.url !== '');

  return (
    <main className="gva-scanapp" aria-labelledby="gv7sa-title">
      <section className="gva-scanapp-copy">
        <p className="gva-eyebrow">Your skin, read by AI</p>
        <h1 id="gv7sa-title" className="gva-scanapp-title">Skin scan is in the GlowVai app</h1>
        <p className="gva-scanapp-text">Scan your face with your phone camera for a personalised routine.</p>
        <CosmeticNote />
        <p className="gva-hint">This website does not take or analyse face photos.</p>

        {stores.length > 0 ? (
          <ul className="gva-stores" aria-label="Get the GlowVai app">
            {stores.map((s) => (
              <li key={s.label}>
                <a href={s.url} target="_blank" rel="noopener noreferrer">
                  <Smartphone size={20} aria-hidden="true" />
                  <span><small>{s.sub}</small><strong>{s.label}</strong></span>
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="gva-notice" role="note">
            <Smartphone size={18} aria-hidden="true" />
            <span><strong>Get the GlowVai app</strong>Search GlowVai on Google Play</span>
          </p>
        )}

        <ol className="gva-how" aria-label="How it works">
          <li><span>1</span>Open the GlowVai app</li>
          <li><span>2</span>Scan your face with the camera</li>
          <li><span>3</span>Get your skin report and a simple routine</li>
        </ol>

        <div className="gva-scanapp-actions">
          <button type="button" className="gva-btn gva-btn-primary" onClick={() => navigate('shop-home')}>
            <ShoppingBag size={18} aria-hidden="true" />
            Continue shopping
          </button>
          <button type="button" className="gva-btn gva-btn-secondary" onClick={() => navigate('shop-browse')}>
            Browse products
          </button>
        </div>
      </section>

      <div className="gva-scanapp-art" aria-hidden="true">
        <ScanDial className="gva-dial" />
        <GlowRing size="xl" spin><ScanFace /></GlowRing>
        <span className="gva-orbit-chip gva-orbit-1">Blemishes</span>
        <span className="gva-orbit-chip gva-orbit-2">Shine</span>
        <span className="gva-orbit-chip gva-orbit-3">Redness</span>
      </div>
    </main>
  );
};
