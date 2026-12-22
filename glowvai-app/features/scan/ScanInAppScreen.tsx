import React, { useEffect, useState } from 'react';
import { ScanFace, ShoppingBag, Smartphone } from 'lucide-react';
import { APP_CTA_LABEL, PLAY_STORE_URL } from '../../../config/app';
import { ScanDial } from '../../../components/motion/ScanDial';
import { useApp } from '../../context/useApp';
import { CosmeticNote } from '../auth/components/CosmeticNote';
import { GlowRing } from '../auth/components/GlowRing';
import { loadLatestScanResult } from './services/scanHistory';

// What the app's scan looks for: blemish marks, plus the values it shows as estimates.
const CHECKS = ['Blemish marks', 'Redness', 'Uneven tone', 'Texture and pores', 'Shine', 'Dark circles'];

// The skin scan happens only in the GlowVai app. Every website scan entry (header, home, bottom bar, old scan, camera
// and result routes) opens this one screen. It never touches the camera or photo files. The install link comes from
// config/app.ts and there is none while it is null.
export const ScanInAppScreen: React.FC = () => {
  const { navigate } = useApp();
  const [hasReport, setHasReport] = useState(false);

  useEffect(() => {
    let active = true;
    loadLatestScanResult().then((result) => {
      if (active) setHasReport(Boolean(result));
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="gva-scanapp" aria-labelledby="gva-scanapp-title">
      <section className="gva-scanapp-copy">
        <p className="gva-eyebrow">In the mobile app</p>
        <h1 id="gva-scanapp-title" className="gva-scanapp-title">Skin scan is in the GlowVai app</h1>
        <p className="gva-scanapp-text">The website does not scan faces, and does not take or analyse face photos.</p>
        <CosmeticNote />

        <h2 className="gva-checks-title">What the scan checks</h2>
        <ul className="gva-checks">
          {CHECKS.map((check) => (
            <li key={check}>{check}</li>
          ))}
        </ul>
        <p className="gva-hint">Blemish marks are found by the model. The other values are estimates, not validated.</p>

        <div className="gva-scanapp-actions">
          {PLAY_STORE_URL ? (
            <a className="gva-btn gva-btn-primary" href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer">
              <Smartphone size={18} aria-hidden="true" />
              {APP_CTA_LABEL}
            </a>
          ) : (
            <p className="gva-soon">
              <Smartphone size={18} aria-hidden="true" />
              {APP_CTA_LABEL}
            </p>
          )}
          <button type="button" className="gva-btn gva-btn-secondary" onClick={() => navigate('shop-home')}>
            <ShoppingBag size={18} aria-hidden="true" />
            Browse the shop
          </button>
        </div>
        {hasReport && (
          <button type="button" className="gva-textbtn" onClick={() => navigate('scan-report')}>
            Open your saved report
          </button>
        )}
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
