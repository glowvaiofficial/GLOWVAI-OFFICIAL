import type { ComponentType } from 'react';
import { lazyScreen } from '../../core/perf/lazyScreen';
import type { PortedScreenName } from '../../core/routes/names';
const OrdersListScreen = lazyScreen(() => import('./OrdersListScreen'), 'OrdersListScreen');
const OrderDetailsScreen = lazyScreen(() => import('./OrderDetailsScreen'), 'OrderDetailsScreen');
const OrderTrackingScreen = lazyScreen(() => import('./OrderTrackingScreen'), 'OrderTrackingScreen');
const ReturnRequestScreen = lazyScreen(() => import('../returns/ReturnRequestScreen'), 'ReturnRequestScreen');
const RateOrderDeliveryScreen = lazyScreen(() => import('./RateOrderDeliveryScreen'), 'RateOrderDeliveryScreen');
const SharedTrackingScreen = lazyScreen(() => import('./SharedTrackingScreen'), 'SharedTrackingScreen');
const OrderOutcomeScreens = {
  success: lazyScreen(() => import('./OrderOutcomeScreens'), 'OrderSuccessScreen'),
  cancelled: lazyScreen(() => import('./OrderOutcomeScreens'), 'OrderCancelledScreen'),
  rejected: lazyScreen(() => import('./OrderOutcomeScreens'), 'OrderRejectedScreen'),
  refund: lazyScreen(() => import('./OrderOutcomeScreens'), 'OrderRefundScreen'),
};
import './orders.css';
import '../../responsive/orders-ported.css';

export const routes: Partial<Record<PortedScreenName, ComponentType>> = {
  'orders-list': OrdersListScreen,
  'orders-detail': OrderDetailsScreen,
  'orders-tracking': OrderTrackingScreen,
  'returns-request': ReturnRequestScreen,
  'orders-rate': RateOrderDeliveryScreen,
  'orders-success': OrderOutcomeScreens.success,
  'orders-cancelled': OrderOutcomeScreens.cancelled,
  'orders-rejected': OrderOutcomeScreens.rejected,
  'orders-refund': OrderOutcomeScreens.refund,
  'orders-shared-tracking': SharedTrackingScreen,
};
