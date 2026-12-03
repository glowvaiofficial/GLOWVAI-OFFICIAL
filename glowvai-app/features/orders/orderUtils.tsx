import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, Package, PackageOpen } from 'lucide-react';
import { useApp } from '../../context/useApp';
import { useCartStore } from '../../core/state/cartStore';
import { defaultVariant, lineKeyOf } from '../../../lib/shop/variants';
import { useCustomerStore } from '../../core/state/customerStore';
import { fetchReorder, type ShopOrder, type ShopOrderItem } from '../../core/services/shopApi';
import { reorderReasonText } from '../../../lib/shop/reorder';

// Helpers shared by the order screens. Orders come from the GlowVai server (GET /api/shop/orders), with any update
// the GlowVai team made applied. Nothing is invented on the device: no rider, no ETA, no map.

// 'unpaid': the customer started an online payment and did not finish it. The order was never placed.
export type OrderTone = 'active' | 'delivered' | 'cancelled' | 'unpaid';

const KNOWN_STATUS: Record<string, string> = {
  PLACED: 'Order placed',
  CONFIRMED: 'Confirmed',
  ACCEPTED: 'Confirmed',
  VENDOR_ACCEPTED: 'Store accepted your order',
  PACKED: 'Packed, waiting for pickup',
  READY_FOR_PICKUP: 'Ready for pickup',
  DISPATCHED: 'On the way',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
  VENDOR_REJECTED: 'Cancelled by the store',
  DELIVERY_FAILED: 'Delivery attempt failed',
  RETURNED_TO_STORE: 'Returned to the store',
  PAYMENT_PENDING: 'Payment not completed',
};

export const statusLabel = (status: string): string => {
  const key = String(status || '').toUpperCase();
  if (KNOWN_STATUS[key]) return KNOWN_STATUS[key];
  const text = key.replace(/_/g, ' ').toLowerCase();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : 'Status not available';
};

// What each status means for the customer, in plain words.
export const statusNote = (order: ShopOrder): string => {
  switch (String(order.status).toUpperCase()) {
    case 'PLACED':
      return 'We have your order. The GlowVai team will confirm it and prepare it for delivery. You can still cancel it.';
    case 'VENDOR_ACCEPTED':
      return 'A GlowVai partner store accepted your order and is getting it ready. You can still cancel it until it is packed.';
    case 'PACKED':
      return 'Your order is packed at the store and waiting for pickup.';
    case 'READY_FOR_PICKUP':
      return 'Your order is packed and ready. A delivery partner is on the way to pick it up.';
    case 'DISPATCHED':
      return 'A delivery partner has your order and is on the way.';
    case 'DELIVERED':
      return 'This order was delivered.';
    case 'PAYMENT_PENDING':
      return 'This order was not placed because the online payment was not completed. Nothing was charged. Add the items to your bag again to order.';
    case 'DELIVERY_FAILED':
      return 'We could not deliver your order this time. The GlowVai team will arrange another attempt, or cancel it and refund any online payment. This page shows each update.';
    case 'RETURNED_TO_STORE':
      return 'This order could not be delivered and went back to the store. Any online payment is refunded.';
    case 'CANCELLED':
    case 'VENDOR_REJECTED':
      return order.cancellationReason ? `Cancelled: ${order.cancellationReason}` : 'This order was cancelled and will not be delivered.';
    default:
      return 'The GlowVai team is working on this order. This page shows each update they record.';
  }
};

export const orderTone = (order: ShopOrder): OrderTone => {
  const status = String(order.status).toUpperCase();
  if (status === 'CANCELLED' || status === 'VENDOR_REJECTED' || status === 'RETURNED_TO_STORE') return 'cancelled';
  if (status === 'DELIVERED') return 'delivered';
  if (status === 'PAYMENT_PENDING') return 'unpaid';
  return 'active';
};

// The outcome screen an ended order opens (null for an order that is still going).
export const outcomeScreenFor = (order: ShopOrder): 'orders-cancelled' | 'orders-rejected' | null => {
  const status = String(order.status).toUpperCase();
  if (status === 'VENDOR_REJECTED') return 'orders-rejected';
  if (status === 'CANCELLED' || status === 'RETURNED_TO_STORE') return 'orders-cancelled';
  return null;
};

// A refund exists to show when an online payment was taken and the order ended, or the payment is already marked refunded.
export const hasRefund = (order: ShopOrder): boolean => {
  const method = String(order.payment?.method || 'COD').toUpperCase();
  const paid = String(order.payment?.status || '').toUpperCase();
  if (paid === 'REFUNDED' || paid === 'PARTIALLY_REFUNDED') return true;
  return outcomeScreenFor(order) !== null && method !== 'COD' && paid === 'PAID';
};

export const isActiveOrder = (order: ShopOrder) => orderTone(order) === 'active';

// An order can be cancelled from the shop until it is packed, and an online order while its payment is still pending
// (its stock and coins come back at once); the server checks this again.
export const canCancel = (order: ShopOrder) => ['PLACED', 'VENDOR_ACCEPTED', 'PAYMENT_PENDING'].includes(String(order.status).toUpperCase());

export const formatRupee = (amount: number) => `₹${Math.round(Number(amount) || 0).toLocaleString('en-IN')}`;

export const formatOrderDate = (value: number | string | null | undefined): string => {
  if (value === null || value === undefined || value === '') return '';
  const date = new Date(typeof value === 'number' ? value : Number(value) || String(value));
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
};

export const itemCountLabel = (order: ShopOrder) => {
  const count = order.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  return `${count} item${count === 1 ? '' : 's'}`;
};

export const orderTotal = (order: ShopOrder): number => Number(order.pricing?.grandTotal) || 0;

export const paymentSummary = (order: ShopOrder): string => {
  const method = String(order.payment?.method || 'COD').toUpperCase();
  const status = String(order.payment?.status || 'PENDING').toUpperCase();
  if (status === 'PAID' || status === 'COMPLETED') return method === 'COD' ? 'Paid on delivery' : 'Paid';
  if (orderTone(order) === 'cancelled') return method === 'COD' ? 'Cash on delivery (nothing to pay)' : 'Payment cancelled';
  if (orderTone(order) === 'unpaid') return 'Payment not completed. Nothing was charged.';
  return method === 'COD' ? 'Pay on delivery' : `Payment ${status.toLowerCase()}`;
};

export const addressLine = (order: ShopOrder): string => {
  const a = order.shippingAddress;
  if (!a) return '';
  return [a.fullAddress, a.city, a.pincode].filter(Boolean).join(', ');
};

// Loads the customer's orders from the server when a screen opens.
export const useShopOrders = () => {
  const orders = useCustomerStore((s) => s.orders);
  const status = useCustomerStore((s) => s.ordersStatus);
  const error = useCustomerStore((s) => s.ordersError);
  const load = useCustomerStore((s) => s.loadOrders);
  useEffect(() => {
    void load();
  }, [load]);
  return { orders, status, error, reload: load };
};

/** Finds the order named in the route params, or the most recent order. */
export const useRequestedOrder = () => {
  const { activeParams } = useApp();
  const { orders, status, error, reload } = useShopOrders();
  const requestedId: string | null = activeParams?.orderId || activeParams?.id || null;
  const order = requestedId ? orders.find((entry) => entry.orderId === requestedId) ?? null : orders[0] ?? null;
  return { order, requestedId, status, error, reload };
};

// "Buy it again" for one order. The server checks every line against today's price and stock: the available items go
// into the bag (at the live price), and the rest are listed on the cart screen with the reason. Nothing is dropped silently.
export const useBuyAgain = () => {
  const { navigate, showToast } = useApp();
  return async (order: ShopOrder) => {
    const res = await fetchReorder(order.orderId);
    if (!res.ok || !res.data) {
      showToast(res.error ?? 'We could not check these items. Try again.');
      return;
    }
    const { available, unavailable } = res.data;
    const titleOf = (productId: string, fallback: string) => fallback || order.items.find((i) => i.productId === productId)?.title || 'An item';
    const { addItem, incrementItem } = useCartStore.getState();
    for (const item of available) {
      addItem({
        productId: item.productId,
        variantId: item.variantId,
        variantLabel: item.variantLabel,
        name: item.name || titleOf(item.productId, ''),
        brand: item.brand,
        price: item.unitPrice,
        mrp: item.originalPrice,
        image: item.imageUrl || order.items.find((i) => i.productId === item.productId)?.imageUrl || '',
      });
      for (let i = 1; i < item.quantity; i += 1) incrementItem(lineKeyOf(item.productId, item.variantId));
    }
    if (available.length === 0 && unavailable.length === 0) {
      showToast('This order has no items to add');
      return;
    }
    if (unavailable.length === 0) showToast('Items added to your bag');
    else if (available.length > 0) showToast('Available items added to your bag');
    navigate(
      'cart-tab',
      unavailable.length > 0
        ? { reorderSkipped: unavailable.map((u) => ({ name: titleOf(u.productId, u.name), reason: reorderReasonText(u.reason) })) }
        : undefined,
    );
  };
};

/** Product photo with a neutral tile when the image is missing or fails to load. */
export const OrderThumb: React.FC<{ item: ShopOrderItem; className?: string }> = ({ item, className }) => {
  const [failed, setFailed] = useState(false);
  if (!item.imageUrl || failed) {
    return (
      <span className={`orders-thumb is-fallback${className ? ` ${className}` : ''}`} role="img" aria-label={item.title}>
        <Package size={20} />
      </span>
    );
  }
  return <img className={`orders-thumb${className ? ` ${className}` : ''}`} src={item.imageUrl} alt={item.title} loading="lazy" onError={() => setFailed(true)} />;
};

interface OrdersEmptyProps {
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const OrdersEmpty: React.FC<OrdersEmptyProps> = ({ title, body, actionLabel = 'Start shopping', onAction }) => {
  const { navigate } = useApp();
  return (
    <section className="orders-empty-state">
      <span className="orders-empty-icon">
        <PackageOpen size={30} />
      </span>
      <h2>{title}</h2>
      <p>{body}</p>
      <button type="button" className="orders-primary-button" onClick={onAction ?? (() => navigate('home'))}>
        {actionLabel} <ArrowRight size={16} />
      </button>
    </section>
  );
};

/** Loading and error states while the orders come from the server. Returns null once they are ready. */
export const OrdersLoadState: React.FC<{ status: string; error: string | null; onRetry: () => void; hasOrders: boolean }> = ({ status, error, onRetry, hasOrders }) => {
  if (hasOrders && status !== 'error') return null;
  if (status === 'error') {
    return (
      <section className="orders-empty-state" role="alert">
        <span className="orders-empty-icon">
          <AlertTriangle size={30} />
        </span>
        <h2>Orders could not be loaded</h2>
        <p>{error || 'Check your connection and try again.'}</p>
        <button type="button" className="orders-primary-button" onClick={onRetry}>
          Try again <ArrowRight size={16} />
        </button>
      </section>
    );
  }
  if (status === 'idle' || status === 'loading') {
    return (
      <section className="orders-empty-state" role="status">
        <span className="orders-empty-icon">
          <PackageOpen size={30} />
        </span>
        <h2>Loading your orders…</h2>
        <p>Getting the latest status from GlowVai.</p>
      </section>
    );
  }
  return null;
};
