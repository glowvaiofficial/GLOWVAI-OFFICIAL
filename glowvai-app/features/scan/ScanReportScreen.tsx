import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/useApp';
import type { SkinAnalysisResult } from '../../core/services/skinModelService';
import { COSMETIC_NOTE } from '../auth/components/CosmeticNote';
import { ScanHeader } from './components/ScanHeader';
import { ScanResultView } from './components/ScanResultView';
import { ScanInAppScreen } from './ScanInAppScreen';
import { deleteScanResult, loadLatestScanResult } from './services/scanHistory';

/** Loads the result passed to the screen, or the latest one saved in this browser, and can delete the saved one. */
export const useLatestScanResult = (passed?: SkinAnalysisResult) => {
  const { showToast } = useApp();
  const [stored, setStored] = useState<SkinAnalysisResult | null>(null);
  const [loaded, setLoaded] = useState(Boolean(passed));
  const [deleted, setDeleted] = useState(false);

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

  const remove = async () => {
    await deleteScanResult();
    setStored(null);
    setDeleted(true);
    showToast('Report deleted from this browser');
  };

  return { result: deleted ? null : passed ?? stored, loaded, remove };
};

export const ScanReportScreen: React.FC = () => {
  const { navigate, goBack, activeParams } = useApp();
  const { result, loaded, remove } = useLatestScanResult(activeParams?.result as SkinAnalysisResult | undefined);

  // With no saved report this route is the same "it is in the app" screen as every other scan route.
  if (loaded && !result) return <ScanInAppScreen />;

  return (
    <div className="gva-report">
      <ScanHeader title="Your saved skin report" subtitle={COSMETIC_NOTE} onBack={goBack} />
      {result && (
        <div className="gva-report-body">
          <ScanResultView result={result} onRetake={() => navigate('scan-tab')} onDelete={remove} />
        </div>
      )}
    </div>
  );
};
