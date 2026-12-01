import type { ComponentType } from 'react';
import { lazyScreen } from '../../core/perf/lazyScreen';
import type { PortedScreenName } from '../../core/routes/names';
import './profile.css';
import '../../responsive/profile-admin.css';
const ProfileOverviewScreen = lazyScreen(() => import('./ProfileOverviewScreen'), 'ProfileOverviewScreen');
const EditProfileScreen = lazyScreen(() => import('./EditProfileScreen'), 'EditProfileScreen');
const SettingsHubScreen = lazyScreen(() => import('../settings/SettingsHubScreen'), 'SettingsHubScreen');
import { routes as settingsRoutes } from '../settings/routes';
const HelpAndSupportScreen = lazyScreen(() => import('./HelpAndSupportScreen'), 'HelpAndSupportScreen');
const ReferralHubScreen = lazyScreen(() => import('./ReferralHubScreen'), 'ReferralHubScreen');
const StudentReferralScreen = lazyScreen(() => import('./StudentReferralScreen'), 'StudentReferralScreen');
const ReferralTransactionsScreen = lazyScreen(() => import('./ReferralTransactionsScreen'), 'ReferralTransactionsScreen');
const SubscriptionsScreen = lazyScreen(() => import('./SubscriptionsScreen'), 'SubscriptionsScreen');
const StudentStatusScreen = lazyScreen(() => import('./StudentStatusScreen'), 'StudentStatusScreen');
const AppDoctorScreen = lazyScreen(() => import('./AppDoctorScreen'), 'AppDoctorScreen');

export const routes: Partial<Record<PortedScreenName, ComponentType>> = {
  ...settingsRoutes,
  'profile-tab': ProfileOverviewScreen,
  // The mobile app's profile-overview route renders the edit screen, so both names do.
  'profile-overview': EditProfileScreen,
  'profile-edit': EditProfileScreen,
  'profile-settings': SettingsHubScreen,
  'profile-support': HelpAndSupportScreen,
  'profile-referrals': ReferralHubScreen,
  'profile-referral-code': StudentReferralScreen,
  'profile-referral-transactions': ReferralTransactionsScreen,
  'profile-subscriptions': SubscriptionsScreen,
  'profile-student-status': StudentStatusScreen,
  'debug-app-doctor': AppDoctorScreen,
};
