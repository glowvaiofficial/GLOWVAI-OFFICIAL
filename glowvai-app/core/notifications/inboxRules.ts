// Pure helpers for the notification centre (web). The native app has the same rules in its own repo, so the two screens
// read alike: the same chips, the same day groups, the same relative times.
import type { InAppNotification, InboxLink } from '../services/shopApi';

export type InboxFilter = 'all' | 'orders' | 'offers' | 'new' | 'account';

export const FILTER_CHIPS: readonly { key: InboxFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'orders', label: 'Orders' },
  { key: 'offers', label: 'Offers and coupons' },
  { key: 'new', label: 'New and brands' },
  { key: 'account', label: 'Account' },
];

export const filterParam = (f: InboxFilter): string | null => (f === 'all' ? null : f);

export const matchesFilter = (n: Pick<InAppNotification, 'category'>, f: InboxFilter): boolean => f === 'all' || n.category === f;

export function relativeTime(ms: number, now: number): string {
  if (!ms) return '';
  const diff = Math.max(0, now - ms);
  const min = Math.floor(diff / 60_000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min} min ago`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function dayLabel(ms: number, now: number): string {
  const startToday = new Date(now);
  startToday.setHours(0, 0, 0, 0);
  if (ms >= startToday.getTime()) return 'Today';
  if (ms >= startToday.getTime() - 86_400_000) return 'Yesterday';
  return new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function groupByDay<T extends { createdAt: number }>(items: readonly T[], now: number): { label: string; items: T[] }[] {
  const groups: { label: string; items: T[] }[] = [];
  for (const item of items) {
    const label = dayLabel(item.createdAt, now);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
}

export interface ScreenTarget {
  screen: string;
  params?: Record<string, string>;
}

const SAFE_ID = /^[A-Za-z0-9_-]{1,140}$/;

const PATH_SCREENS: Record<string, string> = {
  '/orders': 'orders-list',
  '/notifications': 'notifications-list',
  '/search': 'search',
  '/search-filters': 'search',
};

function pathToScreen(value: string): ScreenTarget | null {
  if (!value.startsWith('/') || value.includes('//') || value.includes('..') || value.includes('\\') || /^[a-z][a-z0-9+.-]*:/i.test(value)) return null;
  const screen = PATH_SCREENS[value.split(/[?#]/)[0]];
  return screen ? { screen } : null;
}

// Where a notification opens on the website. Null means it opens nothing (no link, or a link this screen cannot open).
export function linkToScreen(link: InboxLink | null | undefined, type: string): ScreenTarget | null {
  if (!link || typeof link.value !== 'string') return null;
  if (link.kind === 'path') return pathToScreen(link.value);
  if (link.kind === 'brand' || link.kind === 'offer' || link.kind === 'coupon') return SAFE_ID.test(link.value) ? { screen: 'search' } : null;
  if (!SAFE_ID.test(link.value)) return null;
  switch (link.kind) {
    case 'order': {
      const screen =
        type === 'order_cancelled' ? 'orders-cancelled' : type === 'order_rejected' ? 'orders-rejected' : type.startsWith('refund_') ? 'orders-refund' : type === 'order_placed' ? 'orders-success' : 'orders-detail';
      return { screen, params: { orderId: link.value } };
    }
    case 'tracking':
      return { screen: 'orders-tracking', params: { orderId: link.value } };
    case 'product':
      return { screen: 'product-detail', params: { productId: link.value } };
    case 'category':
      return { screen: 'shop-category', params: { categoryId: link.value } };
    default:
      return null;
  }
}
