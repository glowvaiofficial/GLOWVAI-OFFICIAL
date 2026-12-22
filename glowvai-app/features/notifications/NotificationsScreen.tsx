import React, { useEffect, useState } from 'react';
import { ArrowLeft, Bell, ChevronRight, MessageSquare, Package, Sparkles, Star, Tag, User, X } from 'lucide-react';
import { useApp } from '../../context/useApp';
import { useInbox } from '../../core/notifications/inboxStore';
import { FILTER_CHIPS, groupByDay, linkToScreen, relativeTime } from '../../core/notifications/inboxRules';
import { fetchNotificationPrefs, saveNotificationPrefs, type InAppNotification, type NotificationPrefs } from '../../core/services/shopApi';
import { PushPrompt } from './PushPrompt';

const iconFor = (item: InAppNotification) => {
  if (item.category === 'offers') return <Tag size={18} />;
  if (item.category === 'new') return <Sparkles size={18} />;
  if (item.relatedType === 'order') return <Package size={18} />;
  if (item.relatedType === 'review') return <Star size={18} />;
  if (item.relatedType === 'question') return <MessageSquare size={18} />;
  if (item.relatedType === 'account') return <User size={18} />;
  return <Bell size={18} />;
};

const NotificationRow: React.FC<{ item: InAppNotification; now: number; onOpen: (item: InAppNotification) => void; onDismiss: (item: InAppNotification) => void }> = ({ item, now, onOpen, onDismiss }) => {
  const unread = item.readAt === null;
  const opens = linkToScreen(item.link, item.type) !== null;
  return (
    <li className="notif-row">
      <button type="button" className={unread ? 'notif-item is-unread' : 'notif-item'} onClick={() => onOpen(item)}>
        <span className="notif-icon-tile" aria-hidden="true">{item.imageUrl ? <img src={item.imageUrl} alt="" loading="lazy" /> : iconFor(item)}</span>
        <span className="notif-item-copy">
          <span className="notif-item-title">
            {item.title}
            {unread && <span className="notif-sr"> (unread)</span>}
          </span>
          <span className="notif-item-body">{item.body}</span>
          <span className="notif-item-time">{relativeTime(item.createdAt, now)}</span>
        </span>
        {unread && <span className="notif-dot" aria-hidden="true" />}
        {opens && <ChevronRight size={18} aria-hidden="true" />}
      </button>
      <button type="button" className="notif-dismiss" onClick={() => onDismiss(item)} aria-label={`Remove ${item.title}`}>
        <X size={16} aria-hidden="true" />
      </button>
    </li>
  );
};

const PrefSwitch: React.FC<{ label: string; note: string; checked: boolean; disabled?: boolean; onChange: (value: boolean) => void }> = ({ label, note, checked, disabled, onChange }) => (
  <div className="notif-pref">
    <span className="notif-pref-copy">
      <span className="notif-pref-label" id={`pref-${label}`}>{label}</span>
      <span className="notif-pref-note">{note}</span>
    </span>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={`pref-${label}`}
      className={checked ? 'notif-switch is-on' : 'notif-switch'}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span className="notif-switch-knob" aria-hidden="true" />
    </button>
  </div>
);

export const NotificationsScreen: React.FC = () => {
  const { goBack, navigate } = useApp();
  const { items, unreadCount, nextCursor, status, loadingMore, error, refresh, loadMore, markRead, markAllRead, filter, setFilter, refreshUnread, dismiss } = useInbox();
  const [now, setNow] = useState(() => Date.now());
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [prefError, setPrefError] = useState<string | null>(null);

  useEffect(() => {
    void refresh();
    void fetchNotificationPrefs().then((result) => {
      if (result.ok && result.data) {
        setPrefs(result.data.prefs);
        setMarketingConsent(result.data.marketingConsent);
      }
    });
    // Loads once when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // While this screen is open: a cheap unread-count check every 60 seconds, and a full refresh when the tab comes back.
  useEffect(() => {
    const tick = window.setInterval(() => {
      setNow(Date.now());
      if (document.visibilityState === 'visible') void refreshUnread();
    }, 60_000);
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      setNow(Date.now());
      void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const changePref = async (key: keyof NotificationPrefs, value: boolean) => {
    if (!prefs) return;
    setPrefError(null);
    setPrefs({ ...prefs, [key]: value });
    const result = await saveNotificationPrefs({ [key]: value });
    if (result.ok && result.data) setPrefs(result.data.prefs);
    else {
      setPrefs(prefs);
      setPrefError(result.error ?? 'We could not save that choice. Try again.');
    }
  };

  const open = (item: InAppNotification) => {
    if (item.readAt === null) void markRead([item.id]);
    const target = linkToScreen(item.link, item.type);
    if (target) navigate(target.screen as Parameters<typeof navigate>[0], target.params as Parameters<typeof navigate>[1]);
  };

  return (
    <main className="notif-screen">
      <header className="notif-header">
        <button type="button" className="notif-icon-button" onClick={goBack} aria-label="Go back">
          <ArrowLeft size={20} />
        </button>
        <div className="notif-header-copy">
          <h1>Notifications</h1>
          <p>{unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}</p>
        </div>
        {unreadCount > 0 && (
          <button type="button" className="notif-text-button" onClick={() => void markAllRead()}>
            Mark all read
          </button>
        )}
      </header>

      <div className="notif-body">
        <PushPrompt />

        <div className="notif-main">
        <div className="notif-chips" role="tablist" aria-label="Filter notifications">
          {FILTER_CHIPS.map((chip) => (
            <button key={chip.key} type="button" role="tab" aria-selected={filter === chip.key} className={filter === chip.key ? 'notif-chip is-active' : 'notif-chip'} onClick={() => setFilter(chip.key)}>
              {chip.label}
            </button>
          ))}
        </div>

        <section aria-labelledby="notif-list-title">
          <h2 id="notif-list-title" className="notif-section-title">Recent</h2>
          {status === 'loading' && items.length === 0 && (
            <div className="notif-skeleton" role="status" aria-label="Loading your notifications">
              {[0, 1, 2].map((n) => <span key={n} className="notif-skeleton-row" aria-hidden="true" />)}
            </div>
          )}
          {status === 'error' && (
            <div className="notif-empty">
              <p role="alert">{error ?? 'We could not load your notifications.'}</p>
              <button type="button" className="notif-primary" onClick={() => void refresh()}>Try again</button>
            </div>
          )}
          {status === 'ready' && items.length === 0 && (
            <div className="notif-empty">
              <Bell size={28} aria-hidden="true" />
              <p>{filter === 'all' ? 'No notifications yet. Order updates, offers and new arrivals will appear here.' : 'Nothing here yet.'}</p>
            </div>
          )}
          {groupByDay(items, now).map((group) => (
            <div key={group.label} className="notif-group">
              <h3 className="notif-group-title">{group.label}</h3>
              <ul className="notif-list">
                {group.items.map((item) => (
                  <NotificationRow key={item.id} item={item} now={now} onOpen={open} onDismiss={(n) => void dismiss(n.id)} />
                ))}
              </ul>
            </div>
          ))}
          {nextCursor && (
            <button type="button" className="notif-secondary" onClick={() => void loadMore()} disabled={loadingMore}>
              {loadingMore ? 'Loading...' : 'Show older notifications'}
            </button>
          )}
          {status === 'ready' && error && <p className="notif-error" role="alert">{error}</p>}
        </section>
        </div>

        {prefs && (
          <section className="notif-card" aria-labelledby="notif-prefs-title">
            <h2 id="notif-prefs-title">What we message you about</h2>
            <PrefSwitch label="Orders" note="Accepted, packed, out for delivery, delivered, cancelled, payments and refunds." checked={prefs.orders} onChange={(v) => void changePref('orders', v)} />
            <PrefSwitch label="Reviews and questions" note="When your review is published or a question is answered." checked={prefs.reviews} onChange={(v) => void changePref('reviews', v)} />
            <PrefSwitch
              label="Offers"
              note={marketingConsent ? 'Rewards, coins and offers.' : 'Needs marketing updates turned on in your profile first.'}
              checked={prefs.offers}
              disabled={!marketingConsent}
              onChange={(v) => void changePref('offers', v)}
            />
            <p className="notif-note">No pushes between 10 pm and 8 am. Everything still appears in this list.</p>
            {prefError && <p className="notif-error" role="alert">{prefError}</p>}
          </section>
        )}
      </div>
    </main>
  );
};
