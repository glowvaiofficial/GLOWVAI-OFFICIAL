import React, { useEffect, useState } from 'react';
import { Camera, ScanFace } from 'lucide-react';
import { useApp } from '../../context/useApp';
import type { SkinAnalysisResult } from '../../core/services/skinModelService';
import { COSMETIC_NOTE } from '../auth/components/CosmeticNote';
import { GlowRing } from '../auth/components/GlowRing';
import { ScanHeader } from './components/ScanHeader';
import { ScanResultView } from './components/ScanResultView';
import { loadLatestScanResult } from './services/scanHistory';

/** Loads the result passed from the analysis, or the latest one saved in this browser. */
export const useLatestScanResult = (passed?: SkinAnalysisResult) => {
  const [stored, setStored] = useState<SkinAnalysisResult | null>(null);
  const [loaded, setLoaded] = useState(Boolean(passed));

  useEffect(() => {
    if (passed) return;
    let active = true;
    loadLatestScanResult().then((result) => {
      if (!active) return;
      setStored(result);
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [passed]);

  return { result: passed ?? stored, loaded };
};

/** Shown when no real analysis exists yet. No sample or placeholder scores. */
export const ScanReportEmpty: React.FC = () => {
  const { navigate } = useApp();
  return (
    <div className="gva-empty">
      <span className="gva-halo gva-halo-3" aria-hidden="true" />
      <GlowRing size="xl" spin><ScanFace size={36} /></GlowRing>
      <h2 className="gva-empty-title">No skin report on this website</h2>
      <p className="gva-empty-text">
        Skin scans are done in the GlowVai app, and you read your report there. App reports are not shown on this website.
      </p>
      <div className="gva-empty-actions">
        <button type="button" className="gva-btn gva-btn-primary" onClick={() => navigate('scan-tab')}>
          <Camera size={18} />
          Get the GlowVai app
        </button>
      </div>
    </div>
  );
};

export const ScanReportScreen: React.FC = () => {
  const { navigate, goBack, activeParams } = useApp();
  const { result, loaded } = useLatestScanResult(activeParams?.result as SkinAnalysisResult | undefined);

  return (
    <div className="gva-report">
      <ScanHeader title="Your skin report" subtitle={COSMETIC_NOTE} onBack={goBack} />
      {loaded && (
        <div className={`gva-report-body${result ? '' : ' is-empty'}`}>
          {result ? <ScanResultView result={result} onRetake={() => navigate('scan-tab')} /> : <ScanReportEmpty />}
        </div>
      )}
    </div>
  );
};
