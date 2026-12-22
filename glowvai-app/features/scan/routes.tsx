import type { ComponentType } from 'react';
import { lazyScreen } from '../../core/perf/lazyScreen';
import type { PortedScreenName } from '../../core/routes/names';
import './scan.css';
import '../../responsive/scan-ported.css';
const ScanInAppScreen = lazyScreen(() => import('./ScanInAppScreen'), 'ScanInAppScreen');
const ScanReportScreen = lazyScreen(() => import('./ScanReportScreen'), 'ScanReportScreen');

// Scanning is app-only. Every old scan route opens the "Skin scan is in the GlowVai app" screen; a saved report can be opened and deleted.
export const routes: Partial<Record<PortedScreenName, ComponentType>> = {
  'scan-tab': ScanInAppScreen,
  'scan-intro': ScanInAppScreen,
  'scan-camera': ScanInAppScreen,
  'scan-gallery': ScanInAppScreen,
  'scan-preview': ScanInAppScreen,
  'scan-analyzing': ScanInAppScreen,
  'scan-report': ScanReportScreen,
  'scan-failed': ScanInAppScreen,
};
