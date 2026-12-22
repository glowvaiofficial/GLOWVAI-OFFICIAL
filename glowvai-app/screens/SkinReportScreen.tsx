import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ShopHomeScreen } from '../features/shop/screens/ShopHomeScreen';
import { COSMETIC_NOTE } from '../features/auth/components/CosmeticNote';
import { ScanHeader } from '../features/scan/components/ScanHeader';
import { ScanResultView } from '../features/scan/components/ScanResultView';
import { ScanInAppScreen } from '../features/scan/ScanInAppScreen';
import { useLatestScanResult } from '../features/scan/ScanReportScreen';
import '../responsive/entry-scan.css';

// Shows the report saved in this browser (the same one as scan-report) and then reveals the shop below it.
// With no saved report it is the "skin scan is in the app" screen.
export const SkinReportScreen: React.FC = () => {
  const { navigate, goBack } = useApp();
  const { result, loaded, remove } = useLatestScanResult();
  const commerceRef = useRef<HTMLDivElement>(null);
  const [commerceVisible, setCommerceVisible] = useState(false);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('glowvai:commerce-reveal', { detail: { visible: false } }));
    const target = commerceRef.current;
    if (!target) return;
    // Phones scroll inside .screen-content; tablet and desktop scroll the page.
    const wide = window.matchMedia('(min-width: 720px)').matches;
    const root = wide ? null : target.closest('.screen-content');
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setCommerceVisible(true);
      window.dispatchEvent(new CustomEvent('glowvai:commerce-reveal', { detail: { visible: true } }));
      timer = setTimeout(() => navigate('home'), 1150);
      observer.disconnect();
    }, { root, threshold: 0.1, rootMargin: '0px 0px -72px 0px' });
    observer.observe(target);
    return () => {
      observer.disconnect();
      if (timer) clearTimeout(timer);
      window.dispatchEvent(new CustomEvent('glowvai:commerce-reveal', { detail: { visible: false } }));
    };
  }, [navigate, result]);

  if (loaded && !result) return <ScanInAppScreen />;

  return (
    <div className="scan-screen scan-report-screen skin-report-screen">
      <ScanHeader title="Your saved skin report" subtitle={COSMETIC_NOTE} onBack={goBack} />
      {result && (
        <div className="scan-body scan-report-body">
          <ScanResultView result={result} onRetake={() => navigate('face-prep')} onDelete={remove} />
          <p className="skin-report-cue">
            <ArrowDown size={16} /> Scroll down to keep shopping
          </p>
        </div>
      )}

      {result && (
        <div ref={commerceRef} className={`commerce-reveal ${commerceVisible ? 'is-revealed' : 'is-awaiting'}`}>
          <div className="commerce-color-wash" aria-hidden="true" />
          <div className="commerce-reveal-handle" aria-hidden="true" />
          <ShopHomeScreen embedded />
        </div>
      )}
    </div>
  );
};
