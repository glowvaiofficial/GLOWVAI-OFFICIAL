import type { ComponentType } from 'react';
import { lazyScreen } from '../../core/perf/lazyScreen';
import type { PortedScreenName } from '../../core/routes/names';
const WalletScreen = lazyScreen(() => import('./WalletScreen'), 'WalletScreen');

export const routes: Partial<Record<PortedScreenName, ComponentType>> = {
  'wallet-home': WalletScreen,
};
