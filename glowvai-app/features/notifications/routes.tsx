import type { ComponentType } from 'react';
import { lazyScreen } from '../../core/perf/lazyScreen';
import type { PortedScreenName } from '../../core/routes/names';
const NotificationsScreen = lazyScreen(() => import('./NotificationsScreen'), 'NotificationsScreen');
import './notifications.css';

export const routes: Partial<Record<PortedScreenName, ComponentType>> = {
  'notifications-list': NotificationsScreen,
};
