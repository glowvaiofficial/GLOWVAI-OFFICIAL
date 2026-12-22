import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Banknote, Check, CircleDollarSign, Copy, CreditCard, HelpCircle, MapPin, RefreshCw, RotateCcw, ShoppingBag, Store, X } from 'lucide-react';
import { useApp } from '../../context/useApp';
import { apiFetch } from '../../core/services/customerSession';
import { fetchOrderTracking, type OrderTracking } from '../../core/services/shopTracking';
import { useCustomerStore } from '../../core/state/customerStore';
import {
  CANCEL_ACTOR_TEXT,
  COD_NO_PAYMENT_TEXT,
  REFUND_EXPECT_TEXT,
  REFUND_STAGE_TEXT,
  UNPAID_NO_CHARGE_TEXT,
  refundSteps,
  successSteps,
  type OutcomeView,
  type StepView,
} from '../../../lib/shop/orderOutcome';
import { OrdersHeader } from './components/OrdersHeader';
import { OrderThumb, addressLine, formatOrderDate, formatRupee, itemCountLabel, useBuyAgain } from './orderUtils';
import type { ShopOrder } from '../../core/services/shopApi';
import './orderOutcome.css';

// The four order outcome screens: placed (success), cancelled, rejected, refund. Each opens by order id
// (params.orderId), reads the order from the signed-in customer's orders and its outcome from
// GET /api/shop/orders/{id}/refund, and shows only what those hold.

type Load = 'loading' | 'ready' | 'missing' | 'error';

const reduced = (): boolean => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

function useOutcome() {
  const { activeParams } = useApp();
  // The id comes from the screen's params, or from ?orderId= in the address (a link to one order).
  const fromUrl = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('orderId') : null;
  const raw: string | null = activeParams?.orderId || activeParams?.id || fromUrl || null;
  const orderId = raw && /^[A-Za-z0-9-]{6,40}$/.test(raw) ? raw : null;
  const orders = useCustomerStore((s) => s.orders);
  const ordersStatus = useCustomerStore((s) => s.ordersStatus);
  const [outcome, setOutcome] = useState<OutcomeView | null>(null);
  const [state, setState] = useState<Load>('loading');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!orderId) {
      setState('missing');
      return;
    }
    setState('loading');
    const [res] = await Promise.all([apiFetch<{ outcome: OutcomeView }>(`/api/shop/orders/${encodeURIComponent(orderId)}/refund`), useCustomerStore.getState().loadOrders()]);
    if (res.ok && res.data?.outcome) {
      setOutcome(res.data.outcome);
      setState('ready');
    } else {
      setError(res.error ?? null);
      setState(/not found/i.test(res.error ?? '') ? 'missing' : 'error');
    }
  }, [orderId]);

  useEffect(() => {
    void load();
  }, [load]);

  const order: ShopOrder | null = orderId ? orders.find((o) => o.orderId === orderId) ?? null : null;
  return { orderId, order, outcome, state: state === 'ready' && ordersStatus === 'loading' ? 'loading' : state, error, reload: load };
}

const Frame: React.FC<{ title: string; subtitle?: string; className?: string; children: React.ReactNode }> = ({ title, subtitle, className, children }) => {
  const { goBack, navigate } = useApp();
  return (
    <main className={`orders-screen oo-screen ${className ?? ''}`}>
      <OrdersHeader
        title={title}
        subtitle={subtitle}
        onBack={goBack}
        right={
          <button type="button" className="orders-icon-button" aria-label="Get help" onClick={() => navigate('profile-support')}>
            <HelpCircle size={18} />
          </button>
        }
      />
      <div className="orders-body oo-body">{children}</div>
    </main>
  );
};

const Gate: React.FC<{ title: string; state: Load; error: string | null; onRetry: () => void }> = ({ title, state, error, onRetry }) => {
  const { navigate } = useApp();
  return (
    <Frame title={title}>
      <section className="orders-card oo-state" role={state === 'loading' ? 'status' : 'alert'}>
        {state === 'loading' ? (
          <>
            <span className="oo-skel" aria-hidden="true" />
            <span className="oo-skel is-short" aria-hidden="true" />
            <p>Loading your order…</p>
          </>
        ) : (
          <>
            <AlertTriangle size={26} aria-hidden="true" />
            <h2>{state === 'missing' ? 'Order not found' : 'This order could not be loaded'}</h2>
            <p>{state === 'missing' ? 'This order is not on your account.' : error || 'Check your connection and try again.'}</p>
            {state === 'error' ? (
              <button type="button" className="orders-primary-button" onClick={onRetry}>
                <RefreshCw size={16} /> Try again
              </button>
            ) : (
              <button type="button" className="orders-primary-button" onClick={() => navigate('orders-list')}>
                See my orders
              </button>
            )}
          </>
        )}
      </section>
    </Frame>
  );
};

const Ring: React.FC<{ tone: 'ok' | 'bad' | 'warn'; progress: number }> = ({ tone, progress }) => (
  <div className={`oo-ring is-${tone}${reduced() ? ' is-still' : ''}`} style={{ '--oo-progress': progress } as React.CSSProperties} aria-hidden="true">
    <svg viewBox="0 0 120 120" className="oo-ring-svg">
      <circle className="oo-ring-track" cx="60" cy="60" r="54" />
      <circle className="oo-ring-arc" cx="60" cy="60" r="54" pathLength="100" />
    </svg>
    {tone === 'ok' ? <Check size={42} strokeWidth={2.4} className="oo-ring-icon" /> : tone === 'bad' ? <X size={42} strokeWidth={2.4} className="oo-ring-icon" /> : <RotateCcw size={38} strokeWidth={2.2} className="oo-ring-icon" />}
  </div>
);

const Steps: React.FC<{ steps: StepView[]; label: string }> = ({ steps, label }) => (
  <ol className="oo-steps" aria-label={label}>
    {steps.map((step) => (
      <li key={step.label} className={`is-${step.state}`} aria-current={step.state === 'current' ? 'step' : undefined}>
        <span className="oo-dot" aria-hidden="true">
          {step.state === 'done' ? <Check size={14} strokeWidth={3} /> : step.state === 'failed' ? <X size={14} strokeWidth={3} /> : null}
        </span>
        <span className="oo-step-label">{step.label}</span>
        <span className="oo-sr">, {step.state === 'done' ? 'done' : step.state === 'current' ? 'in progress' : step.state === 'failed' ? 'problem' : 'not yet'}</span>
      </li>
    ))}
  </ol>
);

const CopyId: React.FC<{ label: string; value: string }> = ({ label, value }) => {
  const { showToast } = useApp();
  const copy = () => {
    void navigator.clipboard?.writeText(value).then(
      () => showToast(`${label} copied`),
      () => showToast('Copy is not available here'),
    );
  };
  return (
    <div className="oo-row">
      <span>{label}</span>
      <b className="oo-mono">{value}</b>
      <button type="button" className="oo-copy" onClick={copy} aria-label={`Copy ${label}`}>
        <Copy size={15} />
      </button>
    </div>
  );
};

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="oo-row">
    <span>{label}</span>
    <b>{children}</b>
  </div>
);

const when = (ms: number | null | undefined): string => formatOrderDate(ms ?? null);

// How the money stands for an order that ended, in the shop's words (COD: nothing paid; online paid: the refund).
const MoneyNote: React.FC<{ outcome: OutcomeView }> = ({ outcome }) => {
  const { navigate } = useApp();
  const open = () => navigate('orders-refund', { orderId: outcome.orderId });
  if (outcome.refund) {
    const r = outcome.refund;
    return (
      <section className="orders-card oo-card">
        <h2>Your refund</h2>
        <Row label="Amount">{formatRupee(r.amount)}</Row>
        <Row label="Goes back to">{r.methodLabel}</Row>
        <p className="oo-lead">{REFUND_STAGE_TEXT[r.stage]}</p>
        <p className="orders-note">{REFUND_EXPECT_TEXT}</p>
        <button type="button" className="orders-secondary-button is-block" onClick={open}>
          <CircleDollarSign size={16} /> View refund
        </button>
      </section>
    );
  }
  return (
    <section className="orders-card oo-card">
      <h2>Your payment</h2>
      <p className="oo-lead">{outcome.kind === 'unpaid' || outcome.payment.status === 'PENDING' ? (outcome.payment.method === 'COD' ? COD_NO_PAYMENT_TEXT : UNPAID_NO_CHARGE_TEXT) : COD_NO_PAYMENT_TEXT}</p>
    </section>
  );
};

const Released: React.FC<{ outcome: OutcomeView }> = ({ outcome }) => {
  if (!outcome.released.stock && !outcome.released.coins) return null;
  return (
    <section className="orders-card oo-card">
      <h2>What we put back</h2>
      <ul className="oo-list">
        {outcome.released.stock && <li>The items went back into stock.</li>}
        {outcome.released.coins ? <li>{outcome.released.coins} GlowVai coins you used were returned to your wallet.</li> : null}
      </ul>
    </section>
  );
};

const ItemsCard: React.FC<{ order: ShopOrder }> = ({ order }) => (
  <section className="orders-card oo-card">
    <div className="oo-head">
      <h2>Items</h2>
      <span className="orders-count">{itemCountLabel(order)}</span>
    </div>
    {order.items.map((item, i) => (
      <div key={`${item.productId}-${i}`} className="orders-item-row">
        <OrderThumb item={item} />
        <div className="orders-item-copy">
          <b>{item.title}</b>
          <small>
            Qty {item.quantity} · {formatRupee(item.unitPrice)} each
          </small>
        </div>
        <strong className="orders-item-price">{formatRupee(item.unitPrice * item.quantity)}</strong>
      </div>
    ))}
  </section>
);

// 1. ORDER SUCCESS -------------------------------------------------------------------------------------------------
export const OrderSuccessScreen: React.FC = () => {
  const { navigate } = useApp();
  const { orderId, order, outcome, state, error, reload } = useOutcome();
  const [tracking, setTracking] = useState<OrderTracking | null>(null);
  const buyMore = () => navigate('home');

  useEffect(() => {
    if (!orderId) return;
    void fetchOrderTracking(orderId).then((res) => setTracking(res.ok && res.data ? res.data.tracking : null));
  }, [orderId]);

  if (state !== 'ready' || !outcome) return <Gate title="Order placed" state={state} error={error} onRetry={() => void reload()} />;
  if (outcome.kind === 'cancelled' || outcome.kind === 'rejected') {
    return (
      <Frame title="Order update">
        <section className="orders-card oo-state">
          <h2>This order did not go through</h2>
          <button type="button" className="orders-primary-button" onClick={() => navigate(outcome.kind === 'rejected' ? 'orders-rejected' : 'orders-cancelled', { orderId: outcome.orderId })}>
            See what happened
          </button>
        </section>
      </Frame>
    );
  }
  const steps = successSteps(outcome.status);
  const done = steps.filter((s) => s.state === 'done').length;
  const cod = outcome.payment.method === 'COD';
  const window = tracking?.expectedWindow;
  const address = order ? addressLine(order) : tracking?.address ? [tracking.address.fullAddress, tracking.address.city, tracking.address.pincode].filter(Boolean).join(', ') : '';
  const unpaid = outcome.kind === 'unpaid';

  return (
    <Frame title={unpaid ? 'Waiting for payment' : 'Order placed'} subtitle={`#${outcome.orderId}`} className="is-success">
      <section className="oo-hero" aria-live="polite">
        <Ring tone="ok" progress={Math.max(0.25, done / steps.length)} />
        <h1>{unpaid ? 'Payment not completed yet' : 'Your order is placed'}</h1>
        <p>{unpaid ? 'The order is held for you while the payment finishes.' : 'Waiting for a GlowVai partner store to accept it. You can still cancel it until the store accepts.'}</p>
      </section>

      {order && <ItemsCard order={order} />}

      <section className="orders-card oo-card">
        <h2>What happens next</h2>
        <Steps steps={steps} label="Order progress" />
      </section>

      <section className="orders-card oo-card">
        <CopyId label="Order ID" value={outcome.orderId} />
        {outcome.trackingId && <CopyId label="Tracking ID" value={outcome.trackingId} />}
        <Row label={cod ? 'To pay on delivery' : 'Total'}>{formatRupee(outcome.amount)}</Row>
        <Row label="Payment">
          <span className="oo-inline">
            {cod ? <Banknote size={15} /> : <CreditCard size={15} />} {cod ? 'Cash on delivery' : outcome.payment.status === 'PAID' ? 'Paid online' : 'Online payment'}
          </span>
        </Row>
        {order?.createdAt ? <Row label="Placed">{when(order.createdAt)}</Row> : null}
        {window ? (
          <Row label="Expected">
            {when(window.from)} to {when(window.to)}
          </Row>
        ) : null}
        {address ? (
          <Row label="Deliver to">
            <span className="oo-inline">
              <MapPin size={15} /> {address}
            </span>
          </Row>
        ) : null}
        {cod && <p className="orders-note">Pay the delivery partner when your order arrives.</p>}
      </section>

      <div className="oo-actions">
        <button type="button" className="orders-primary-button" onClick={() => navigate('orders-tracking', { orderId: outcome.orderId })}>
          <Store size={16} /> Track order
        </button>
        <button type="button" className="orders-secondary-button" onClick={() => navigate('orders-detail', { orderId: outcome.orderId })}>
          View order
        </button>
        <button type="button" className="orders-secondary-button" onClick={buyMore}>
          <ShoppingBag size={16} /> Continue shopping
        </button>
      </div>
    </Frame>
  );
};

// 2. ORDER CANCELLED -----------------------------------------------------------------------------------------------
export const OrderCancelledScreen: React.FC = () => {
  const { navigate } = useApp();
  const buyAgain = useBuyAgain();
  const { order, outcome, state, error, reload } = useOutcome();
  if (state !== 'ready' || !outcome) return <Gate title="Order cancelled" state={state} error={error} onRetry={() => void reload()} />;
  if (outcome.kind === 'success') {
    return (
      <Frame title="Order">
        <section className="orders-card oo-state">
          <h2>This order is active</h2>
          <button type="button" className="orders-primary-button" onClick={() => navigate('orders-detail', { orderId: outcome.orderId })}>
            View order
          </button>
        </section>
      </Frame>
    );
  }
  if (outcome.kind === 'rejected') return <OrderRejectedScreen />;
  const actor = outcome.actor ?? 'unknown';
  return (
    <Frame title="Order cancelled" subtitle={`#${outcome.orderId}`} className="is-cancelled">
      <section className="oo-hero" aria-live="polite">
        <Ring tone="bad" progress={1} />
        <h1>{CANCEL_ACTOR_TEXT[actor]}</h1>
        {outcome.endedAt ? <p>{when(outcome.endedAt)}</p> : null}
      </section>

      {outcome.reason ? (
        <section className="orders-card oo-card">
          <Row label="Reason">{outcome.reason}</Row>
        </section>
      ) : null}

      <MoneyNote outcome={outcome} />
      <Released outcome={outcome} />
      {order && <ItemsCard order={order} />}

      <div className="oo-actions">
        {order && (
          <button type="button" className="orders-primary-button" onClick={() => void buyAgain(order)}>
            <RotateCcw size={16} /> Reorder
          </button>
        )}
        <button type="button" className="orders-secondary-button" onClick={() => navigate('shop-browse')}>
          <ShoppingBag size={16} /> Browse
        </button>
        <button type="button" className="orders-secondary-button" onClick={() => navigate('profile-support', { orderId: outcome.orderId })}>
          <HelpCircle size={16} /> Get help
        </button>
      </div>
    </Frame>
  );
};

// 3. ORDER REJECTED ------------------------------------------------------------------------------------------------
export const OrderRejectedScreen: React.FC = () => {
  const { navigate } = useApp();
  const buyAgain = useBuyAgain();
  const { order, outcome, state, error, reload } = useOutcome();
  if (state !== 'ready' || !outcome) return <Gate title="Order not accepted" state={state} error={error} onRetry={() => void reload()} />;
  return (
    <Frame title="Order not accepted" subtitle={`#${outcome.orderId}`} className="is-rejected">
      <section className="oo-hero" aria-live="polite">
        <Ring tone="warn" progress={1} />
        <h1>Sorry, we could not take this order</h1>
        <p>The store could not accept your order this time. We are sorry for the trouble.</p>
      </section>

      {outcome.reason ? (
        <section className="orders-card oo-card">
          <Row label="Reason">{outcome.reason}</Row>
        </section>
      ) : null}

      <MoneyNote outcome={outcome} />
      <Released outcome={outcome} />

      <section className="orders-card oo-card">
        <h2>What you can do</h2>
        <ul className="oo-list">
          <li>Try again in a few minutes. Another store may be able to take it.</li>
          <li>Check your delivery address and pincode.</li>
          <li>Look at similar products in the shop.</li>
        </ul>
      </section>
      {order && <ItemsCard order={order} />}

      <div className="oo-actions">
        {order && (
          <button type="button" className="orders-primary-button" onClick={() => void buyAgain(order)}>
            <RotateCcw size={16} /> Try again
          </button>
        )}
        <button type="button" className="orders-secondary-button" onClick={() => navigate('address-list')}>
          <MapPin size={16} /> Change address
        </button>
        <button type="button" className="orders-secondary-button" onClick={() => navigate('profile-support', { orderId: outcome.orderId })}>
          <HelpCircle size={16} /> Contact support
        </button>
      </div>
    </Frame>
  );
};

// 4. ORDER REFUND --------------------------------------------------------------------------------------------------
export const OrderRefundScreen: React.FC = () => {
  const { navigate } = useApp();
  const { outcome, state, error, reload } = useOutcome();
  if (state !== 'ready' || !outcome) return <Gate title="Refund" state={state} error={error} onRetry={() => void reload()} />;
  const r = outcome.refund;
  return (
    <Frame title="Refund status" subtitle={`#${outcome.orderId}`} className="is-refund">
      {!r ? (
        <section className="orders-card oo-state">
          <CircleDollarSign size={26} aria-hidden="true" />
          <h2>No refund for this order</h2>
          <p>{outcome.payment.method === 'COD' ? COD_NO_PAYMENT_TEXT : UNPAID_NO_CHARGE_TEXT}</p>
          <button type="button" className="orders-primary-button" onClick={() => navigate('orders-detail', { orderId: outcome.orderId })}>
            View order
          </button>
        </section>
      ) : (
        <>
          <section className="oo-hero" aria-live="polite">
            <Ring tone={r.stage === 'failed' ? 'bad' : 'ok'} progress={r.stage === 'completed' ? 1 : r.stage === 'sent' ? 0.75 : r.stage === 'approved' ? 0.5 : 0.25} />
            <h1>{formatRupee(r.amount)}</h1>
            <p>{REFUND_STAGE_TEXT[r.stage]}</p>
          </section>

          <section className="orders-card oo-card">
            <h2>Progress</h2>
            <Steps steps={refundSteps(r.stage)} label="Refund progress" />
          </section>

          <section className="orders-card oo-card">
            <Row label="Amount">{formatRupee(r.amount)}</Row>
            <Row label="Goes back to">{r.methodLabel}</Row>
            {r.reference ? <Row label="Reference"><span className="oo-mono">{r.reference}</span></Row> : null}
            {r.updatedAt ? <Row label="Last update">{when(r.updatedAt)}</Row> : null}
            <p className="orders-note">{REFUND_EXPECT_TEXT}</p>
          </section>

          {r.timeline.length > 0 && (
            <section className="orders-card oo-card">
              <h2>Timeline</h2>
              <ol className="oo-timeline">
                {r.timeline.map((t, i) => (
                  <li key={`${t.label}-${i}`}>
                    <b>{t.label}</b>
                    {t.at ? <small>{when(t.at)}</small> : null}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </>
      )}
      <div className="oo-actions">
        <button type="button" className={r ? 'orders-primary-button' : 'orders-secondary-button'} onClick={() => navigate('orders-detail', { orderId: outcome.orderId })}>
          View order
        </button>
        <button type="button" className="orders-secondary-button" onClick={() => navigate('profile-support', { orderId: outcome.orderId })}>
          <HelpCircle size={16} /> Contact support
        </button>
      </div>
    </Frame>
  );
};
