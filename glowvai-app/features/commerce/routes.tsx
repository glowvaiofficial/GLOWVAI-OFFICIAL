import type { ComponentType } from 'react';
import { lazyScreen } from '../../core/perf/lazyScreen';
import type { PortedScreenName } from '../../core/routes/names';
import './commerce.css';
import '../../responsive/commerce-ported.css';
import './checkout.css';
import './commerce-spacing.css';
import './premium.css';
import '../shop/styles/v2-product.css';
const CartScreen = lazyScreen(() => import('./CartScreen'), 'CartScreen');
const CheckoutReviewScreen = lazyScreen(() => import('./CheckoutReviewScreen'), 'CheckoutReviewScreen');
const PaymentMethodScreen = lazyScreen(() => import('./PaymentMethodScreen'), 'PaymentMethodScreen');
const PaymentProcessingScreen = lazyScreen(() => import('./PaymentProcessingScreen'), 'PaymentProcessingScreen');
const PaymentSuccessScreen = lazyScreen(() => import('./PaymentResultScreens'), 'PaymentSuccessScreen');
const PaymentFailedScreen = lazyScreen(() => import('./PaymentResultScreens'), 'PaymentFailedScreen');
const AddressListScreen = lazyScreen(() => import('./AddressScreens'), 'AddressListScreen');
const AddAddressScreen = lazyScreen(() => import('./AddressScreens'), 'AddAddressScreen');
const LocationSetupScreen = lazyScreen(() => import('./LocationScreens'), 'LocationSetupScreen');
const LocationMapPickerScreen = lazyScreen(() => import('./LocationScreens'), 'LocationMapPickerScreen');
const ServiceabilityScreen = lazyScreen(() => import('./LocationScreens'), 'ServiceabilityScreen');

export const routes: Partial<Record<PortedScreenName, ComponentType>> = {
  'cart-tab': CartScreen,
  checkout: CheckoutReviewScreen,
  'checkout-review': CheckoutReviewScreen,
  'checkout-payment-method': PaymentMethodScreen,
  'checkout-payment-processing': PaymentProcessingScreen,
  'checkout-payment-success': PaymentSuccessScreen,
  'checkout-payment-failed': PaymentFailedScreen,
  'address-list': AddressListScreen,
  'address-add': AddAddressScreen,
  'address-saved': AddressListScreen,
  'location-setup': LocationSetupScreen,
  'location-map-picker': LocationMapPickerScreen,
  'location-serviceability': ServiceabilityScreen,
};
