/**
 * Screen names for every screen ported from the GlowVAI mobile app.
 * These are added to the navigation ScreenName union so the existing AppContext navigate() works for them.
 * Existing NOV FINAL screen names are not changed.
 */

export type PortedScreenName =
  // Auth & onboarding (features/auth, features/onboarding)
  | 'auth-welcome'
  | 'auth-onboarding'
  | 'auth-onboarding-success'
  | 'auth-login'
  | 'auth-otp'
  | 'auth-verify-otp'
  | 'auth-profile-setup'
  | 'auth-skin-survey'
  | 'auth-change-phone'
  | 'auth-student-verify'
  | 'auth-permissions'
  // Shop, catalog, search, product (features/shop)
  | 'shop-home'
  | 'shop-browse'
  | 'shop-category'
  | 'shop-product'
  | 'shop-product-reviews'
  | 'shop-search-filters'
  | 'shop-wishlist'
  // Cart, checkout, payment, address, location (features/cart, checkout, location)
  | 'cart-tab'
  | 'checkout'
  | 'checkout-review'
  | 'checkout-express'
  | 'checkout-payment-method'
  | 'checkout-payment-processing'
  | 'checkout-payment-success'
  | 'checkout-payment-failed'
  | 'address-list'
  | 'address-add'
  | 'address-saved'
  | 'location-setup'
  | 'location-map-picker'
  | 'location-serviceability'
  // Orders & tracking (features/orders)
  | 'orders-list'
  | 'orders-detail'
  | 'orders-tracking'
  | 'orders-rate'
  // Order outcome screens (features/orders/OrderOutcomeScreens): placed, cancelled, rejected, refund. Open by params.orderId.
  | 'orders-success'
  | 'orders-cancelled'
  | 'orders-rejected'
  | 'orders-refund'
  | 'returns-request'
  // Skin scan (features/scan, features/recommendations)
  | 'scan-tab'
  | 'scan-intro'
  | 'scan-camera'
  | 'scan-gallery'
  | 'scan-preview'
  | 'scan-analyzing'
  | 'scan-report'
  | 'scan-failed'
  // Profile, settings, support, referrals (features/profile, settings, support, referrals)
  | 'profile-tab'
  | 'profile-overview'
  | 'profile-edit'
  | 'profile-settings'
  | 'profile-support'
  | 'profile-referrals'
  | 'profile-referral-code'
  | 'profile-referral-transactions'
  | 'profile-subscriptions'
  | 'profile-student-status'
  // GlowVai Coins wallet: balance, top-up, history (features/wallet)
  | 'wallet-home'
  // Notifications (features/notifications)
  | 'notifications-list'
  // Routine and ingredient guidance (features/recommendations)
  | 'recommend-overview'
  | 'recommend-routine'
  | 'recommend-ingredients'
  | 'recommend-patch-test'
  | 'recommend-checkout'
  // Public shared tracking link (features/orders): /shop?track=ORDER&k=TOKEN
  | 'orders-shared-tracking'
  // Debug
  | 'debug-app-doctor'
  // Account settings hub (features/settings). 'profile-settings' is the hub itself.
  | 'settings-language'
  | 'settings-notifications'
  | 'settings-activity'
  | 'settings-wallet'
  | 'settings-gift-cards'
  | 'settings-privacy'
  | 'settings-sell'
  | 'settings-affiliate'
  | 'help-index'
  | 'help-faq'
  | 'help-terms'
  | 'help-privacy'
  // Privacy and security (features/privacy): privacy centre, devices, saved payment methods, gift cards
  | 'privacy-center'
  | 'privacy-devices'
  | 'payment-methods'
  | 'gift-cards';
