import React, { Suspense } from 'react';
import './styles';
import { lazyScreen, prefetchScreens } from './core/perf/lazyScreen';
import { auth } from './core/config/firebase';
import { AppProvider } from './context/AppContext';
import { ThemeLoader } from './core/theme/ThemeLoader';
import { BagQuoteSync } from './features/commerce/BagQuoteSync';
import { useApp } from './context/useApp';
import { AndroidStatusBar } from './components/common/AndroidStatusBar';
import { BottomNavBar } from './components/common/BottomNavBar';
import { WebHeader } from './components/common/WebHeader';
import { StoresClosedBar } from './components/common/StoresClosedBar';
import { AccountMenu, showsAccountMenu } from './components/common/AccountMenu';
import { portedRoutes } from './routes';
import { startProductFeed } from './core/services/productFeed';
import { ProductFeedNotice } from './components/common/ProductFeedNotice';
import { OfflineNotice } from './features/shop/shared/StateScreens';
import { applyScroll, takeScrollRestore } from './context/scrollMemory';

// Order notifications and the inbox bridge are not needed for the first paint: they load once the home screen has settled.
const OrderNotifications = lazyScreen(() => import('./core/notifications/OrderNotifications'), 'OrderNotifications');
const InboxBridge = lazyScreen(() => import('./core/notifications/InboxBridge'), 'InboxBridge');

// Mounts its children a moment after the first paint.
const AfterFirstPaint: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [on, setOn] = React.useState(false);
  React.useEffect(() => {
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const timer = window.setTimeout(() => (idle ? idle(() => setOn(true), { timeout: 3000 }) : setOn(true)), 6000);
    return () => window.clearTimeout(timer);
  }, []);
  return on ? <Suspense fallback={null}>{children}</Suspense> : null;
};

// Screens
const WelcomeScreen = lazyScreen(() => import('./screens/WelcomeScreen'), 'WelcomeScreen');
const OnboardingScreen = lazyScreen(() => import('./screens/OnboardingScreen'), 'OnboardingScreen');
const LoginScreen = lazyScreen(() => import('./screens/LoginScreen'), 'LoginScreen');
const PhoneSignInScreen = lazyScreen(() => import('./features/auth/PhoneSignInScreen'), 'PhoneSignInScreen');
const OtpScreen = lazyScreen(() => import('./features/auth/OtpScreen'), 'OtpScreen');
const ScanInAppScreen = lazyScreen(() => import('./features/scan/ScanInAppScreen'), 'ScanInAppScreen');
const SkinReportScreen = lazyScreen(() => import('./screens/SkinReportScreen'), 'SkinReportScreen');
import { ShopHomeScreen } from './features/shop/screens/ShopHomeScreen';
const CategoryScreen = lazyScreen(() => import('./screens/CategoryScreen'), 'CategoryScreen');
const SearchScreen = lazyScreen(() => import('./screens/SearchScreen'), 'SearchScreen');
const ProductDetailScreen = lazyScreen(() => import('./screens/ProductDetailScreen'), 'ProductDetailScreen');
const CartScreen = lazyScreen(() => import('./screens/CartScreen'), 'CartScreen');
const StreakTrackingScreen = lazyScreen(() => import('./screens/StreakTrackingScreen'), 'StreakTrackingScreen');
const SupportScreen = lazyScreen(() => import('./screens/SupportScreen'), 'SupportScreen');
const StudentReferralScreen = lazyScreen(() => import('./screens/StudentReferralScreen'), 'StudentReferralScreen');
const OrdersListScreen = lazyScreen(() => import('./features/orders/OrdersListScreen'), 'OrdersListScreen');
const OrderDetailsScreen = lazyScreen(() => import('./features/orders/OrderDetailsScreen'), 'OrderDetailsScreen');
const OrderTrackingScreen = lazyScreen(() => import('./features/orders/OrderTrackingScreen'), 'OrderTrackingScreen');
const PaymentSuccessScreen = lazyScreen(() => import('./features/commerce/PaymentResultScreens'), 'PaymentSuccessScreen');
const ProfileOverviewScreen = lazyScreen(() => import('./features/profile/ProfileOverviewScreen'), 'ProfileOverviewScreen');
import './features/shop/styles/v4-allscreens.css';
import './features/shop/styles/v5-home.css';
import './features/shop/styles/v5-catalogue.css';
import './features/shop/styles/v5-checkout.css';
import './features/shop/styles/v5-auth-scan.css';
import './features/shop/styles/v5-audit.css';
import './features/shop/styles/v5-account.css';
import './features/shop/styles/v7-location.css';
import './features/shop/styles/v7-home.css';
import './features/shop/styles/v7-fixes.css';
import './features/shop/styles/v7-footer.css';
import './features/shop/styles/v7-account.css';
import './features/shop/styles/v7-scan-app.css';
import './features/shop/styles/v8-foundation.css';
import './features/shop/styles/v8-discover.css';
import './features/shop/styles/v8-checkout.css';
import './features/shop/styles/v8-account.css';
import './features/shop/styles/v8-home.css';
import './features/shop/styles/v8-product.css';
import './features/shop/styles/v8-auth.css';
import './features/shop/styles/v8-browse.css';
import './features/shop/styles/v8-account2.css';
import './features/shop/styles/v9-foundation.css';
import './features/shop/styles/v9-browse.css';
import './features/shop/styles/v9-checkout.css';
import './features/shop/styles/v9-orders.css';
import './features/shop/styles/v9-account.css';
import './features/shop/styles/v9-auth-scan.css';

const AppContent: React.FC = () => {
  const { currentScreen, activeParams, toastMessage, navigate } = useApp();

  // Each screen opens at the top, except when Back returns to a list: that list comes back at the position it was left.
  React.useEffect(() => {
    const restoreY = takeScrollRestore();
    const y = restoreY ?? 0;
    applyScroll(y);
    // The list may not be laid out yet on this frame, so the position is applied again on the next one.
    if (restoreY !== null) requestAnimationFrame(() => applyScroll(y));
  }, [currentScreen, activeParams]);

  // Products come from the database. The feed stays open while the app is on screen.
  React.useEffect(() => startProductFeed(), []);

  // The screens opened most often are fetched ahead of time once the home screen has settled.
  React.useEffect(
    () =>
      prefetchScreens([
        () => import('./features/shop/screens/ShopProductScreen'),
        () => import('./features/shop/screens/ShopBrowseScreen'),
        () => import('./features/commerce/CartScreen'),
        () => import('./features/shop/screens/ShopSearchFiltersScreen'),
        () => import('./features/shop/screens/ShopCategoryScreen'),
      ]),
    []
  );

  // A shared product link (/shop?product=ID) opens that product once the app starts.
  React.useEffect(() => {
    try {
      const productId = new URLSearchParams(window.location.search).get('product');
      if (productId && /^[A-Za-z0-9_-]{1,140}$/.test(productId)) navigate('shop-product', { productId });
      // A notification link: an order opens its details, and inbox=1 opens the notifications list.
      const orderId = new URLSearchParams(window.location.search).get('order');
      if (orderId && /^[A-Za-z0-9_-]{1,140}$/.test(orderId)) navigate('orders-detail', { orderId });
      else if (new URLSearchParams(window.location.search).get('inbox') === '1') navigate('notifications-list');
      // A shared tracking link (/shop?track=ORDER&k=TOKEN): the public view of that one order.
      const track = new URLSearchParams(window.location.search).get('track');
      const shareToken = new URLSearchParams(window.location.search).get('k');
      if (track && shareToken && /^[A-Za-z0-9-]{6,40}$/.test(track) && /^[A-Za-z0-9_-]{43}$/.test(shareToken)) navigate('orders-shared-tracking', { orderId: track, token: shareToken });
    } catch {
      // Unreadable address: open the normal start screen.
    }
  }, []);

  const renderScreen = () => {
    const PortedScreen = portedRoutes[currentScreen as keyof typeof portedRoutes];
    if (PortedScreen) return <PortedScreen />;

    switch (currentScreen) {
      case 'welcome':
        return <WelcomeScreen />;
      case 'onboarding':
        return <OnboardingScreen />;
      // Sign-in with a mobile number, then the code. The details form (name, email, address) is 'customer-details'.
      case 'login':
        return <PhoneSignInScreen />;
      case 'otp':
        return <OtpScreen />;
      case 'customer-details':
        return <LoginScreen />;
      // Older face-scan routes open the app-only scan screen.
      case 'face-prep':
      case 'face-capture':
      case 'face-loading':
        return <ScanInAppScreen />;
      case 'skin-report':
        return <SkinReportScreen />;
      case 'home':
        return <ShopHomeScreen />;
      case 'categories':
        return <CategoryScreen />;
      case 'search':
        return <SearchScreen />;
      case 'product-detail':
        return <ProductDetailScreen />;
      case 'cart':
        return <CartScreen />;
      // Older order screen names open the screens that read orders from the server.
      case 'payment-status':
      case 'order-confirmation':
        return <PaymentSuccessScreen />;
      case 'order-cancelled':
        return <OrderDetailsScreen />;
      case 'order-tracking':
        return <OrderTrackingScreen />;
      case 'streak-tracking':
        return <StreakTrackingScreen />;
      case 'order-history':
        return <OrdersListScreen />;
      case 'profile':
        return <ProfileOverviewScreen />;
      case 'support':
        return <SupportScreen />;
      case 'student-referral':
        return <StudentReferralScreen />;
      default:
        return <ShopHomeScreen />;
    }
  };

  return (
    <div className="app-viewport">
      <AndroidStatusBar tone={['welcome', 'onboarding', 'login', 'otp'].includes(currentScreen) ? 'brand' : 'light'} />
      <WebHeader />
      <StoresClosedBar />
      <ProductFeedNotice />
      <OfflineNotice />
      <div className="screen-content">{showsAccountMenu(currentScreen) && <AccountMenu />}<Suspense fallback={<div aria-busy="true" />}>{renderScreen()}</Suspense></div>
      <BottomNavBar />
      {toastMessage && (
        <div className="gv-toast" role="status" aria-live="polite">
          {toastMessage}
        </div>
      )}
      <AfterFirstPaint>
        <OrderNotifications />
        <InboxBridge />
      </AfterFirstPaint>
    </div>
  );
};

// The saved session is read before the shop opens, so the first screen is chosen with the right account. A slow
// Firebase answer never holds the shop for more than five seconds.
const useSessionReady = (): boolean => {
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => {
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        setReady(true);
      }
    };
    const timer = window.setTimeout(finish, 5000);
    const restored = auth?.authStateReady ? auth.authStateReady() : Promise.resolve();
    restored.then(finish, finish);
    return () => window.clearTimeout(timer);
  }, []);
  return ready;
};

export const App: React.FC = () => {
  const ready = useSessionReady();
  if (!ready) return <div className="app-viewport glowvai-boot" aria-busy="true" />;
  return (
    <AppProvider>
      <ThemeLoader />
      <BagQuoteSync />
      <AppContent />
    </AppProvider>
  );
};
