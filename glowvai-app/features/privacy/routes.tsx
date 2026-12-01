import type { ComponentType } from 'react';
import { lazyScreen } from '../../core/perf/lazyScreen';
import type { PortedScreenName } from '../../core/routes/names';
const PrivacyCenterScreen = lazyScreen(() => import('./PrivacyCenterScreen'), 'PrivacyCenterScreen');
const DevicesScreen = lazyScreen(() => import('./DevicesScreen'), 'DevicesScreen');
const PaymentMethodsScreen = lazyScreen(() => import('./PaymentMethodsScreen'), 'PaymentMethodsScreen');
const GiftCardsScreen = lazyScreen(() => import('./GiftCardsScreen'), 'GiftCardsScreen');

export const routes: Partial<Record<PortedScreenName, ComponentType>> = {
  'privacy-center': PrivacyCenterScreen,
  'privacy-devices': DevicesScreen,
  'payment-methods': PaymentMethodsScreen,
  'gift-cards': GiftCardsScreen,
};
