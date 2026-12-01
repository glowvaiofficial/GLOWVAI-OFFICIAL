import type { ComponentType } from 'react';
import { lazyScreen } from '../../core/perf/lazyScreen';
import type { PortedScreenName } from '../../core/routes/names';
import './auth.css';
import '../../responsive/auth-ported.css';
const OnboardingScreen = lazyScreen(() => import('../../screens/OnboardingScreen'), 'OnboardingScreen');
const OnboardingSuccessScreen = lazyScreen(() => import('./OnboardingSuccessScreen'), 'OnboardingSuccessScreen');
const PhoneSignInScreen = lazyScreen(() => import('./PhoneSignInScreen'), 'PhoneSignInScreen');
const OtpScreen = lazyScreen(() => import('./OtpScreen'), 'OtpScreen');
const ProfileSetupScreen = lazyScreen(() => import('./ProfileSetupScreen'), 'ProfileSetupScreen');
const SkinSurveyScreen = lazyScreen(() => import('./SkinSurveyScreen'), 'SkinSurveyScreen');
const ChangePhoneNumberScreen = lazyScreen(() => import('./ChangePhoneNumberScreen'), 'ChangePhoneNumberScreen');
const StudentVerificationScreen = lazyScreen(() => import('./StudentVerificationScreen'), 'StudentVerificationScreen');
const PermissionsScreen = lazyScreen(() => import('./PermissionsScreen'), 'PermissionsScreen');

export const routes: Partial<Record<PortedScreenName, ComponentType>> = {
  'auth-welcome': OnboardingScreen,
  // The optional intro (also reached from the shop banner and the settings hub). Its last step opens the skin quiz.
  'auth-onboarding': OnboardingScreen,
  'auth-onboarding-success': OnboardingSuccessScreen,
  // Sign-in with a mobile number and the SMS code. No name, email or skin questions at sign-up.
  'auth-login': PhoneSignInScreen,
  'auth-otp': OtpScreen,
  'auth-verify-otp': OtpScreen,
  'auth-profile-setup': ProfileSetupScreen,
  'auth-skin-survey': SkinSurveyScreen,
  'auth-change-phone': ChangePhoneNumberScreen,
  'auth-student-verify': StudentVerificationScreen,
  'auth-permissions': PermissionsScreen,
};
