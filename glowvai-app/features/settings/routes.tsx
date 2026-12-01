import type { ComponentType } from 'react';
import { lazyScreen } from '../../core/perf/lazyScreen';
import type { PortedScreenName } from '../../core/routes/names';
const LanguageSettings = lazyScreen(() => import('./LanguageSettings'), 'LanguageSettings');
const NotificationSettings = lazyScreen(() => import('./NotificationSettings'), 'NotificationSettings');
const ActivityScreen = lazyScreen(() => import('./ActivityScreen'), 'ActivityScreen');
const FaqScreen = lazyScreen(() => import('./HelpScreens'), 'FaqScreen');
const HelpIndexScreen = lazyScreen(() => import('./HelpScreens'), 'HelpIndexScreen');
const PrivacyPolicyScreen = lazyScreen(() => import('./HelpScreens'), 'PrivacyPolicyScreen');
const TermsScreen = lazyScreen(() => import('./HelpScreens'), 'TermsScreen');
const SettingsWebPage = lazyScreen(() => import('./SettingsLinks'), 'SettingsWebPage');

// Full-page routes for the Settings hub. The profile route map spreads these in.
// Wallet, gift cards and privacy open their own team's pages from the hub. Sell and affiliate open the web pages.
export const routes: Partial<Record<PortedScreenName, ComponentType>> = {
  'settings-language': () => <LanguageSettings />,
  'settings-notifications': () => <NotificationSettings />,
  'settings-activity': () => <ActivityScreen />,
  'settings-sell': () => <SettingsWebPage href="/sell" titleKey="section.sell.title" label="Open Sell on GlowVai" />,
  'settings-affiliate': () => <SettingsWebPage href="/affiliate" titleKey="section.affiliate.title" label="Open affiliate programme" />,
  'help-index': () => <HelpIndexScreen />,
  'help-faq': () => <FaqScreen />,
  'help-terms': () => <TermsScreen />,
  'help-privacy': () => <PrivacyPolicyScreen />,
};
