import { useEffect, useState } from 'react';
import { Bell, Coins, ChevronRight, Gift, Heart, HelpCircle, MapPin, Package, ScanFace, Settings, ShieldCheck, Sparkles } from 'lucide-react';
import { GlowRing } from '../auth/components/GlowRing';
import { fetchWallet } from '../../core/services/walletApi';
import { useInbox } from '../../core/notifications/inboxStore';
import { useApp } from '../../context/useApp';
import { getInitials, ProfileHeader, ProfileListItem } from './ProfileShared';
import { formatRupee, orderTotal, statusLabel as orderStatusLabel, useShopOrders } from '../orders/orderUtils';

const countLabel = (count: number, singular: string, plural = `${singular}s`): string =>
  `${count} ${count === 1 ? singular : plural}`;

export const ProfileOverviewScreen = () => {
  const { user, customerDetails, skinReports, activeReport, wishlist, navigate } = useApp();
  const { orders } = useShopOrders();
  const name = customerDetails?.fullName || user?.name || 'Add your details';
  const phone = customerDetails?.phoneNumber ? `+91 ${customerDetails.phoneNumber} · not verified yet` : 'Name and mobile number not added';
  const report = activeReport ?? skinReports[0] ?? null;
  const recentOrder = orders[0] ?? null;
  const unread = useInbox((s) => s.unreadCount);
  // The coin balance comes from the wallet route; when it cannot be read the chip is simply not shown.
  const [coins, setCoins] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    void fetchWallet().then((res) => {
      if (live && res.ok && typeof res.data?.wallet?.balance === 'number') setCoins(res.data.wallet.balance);
    });
    return () => { live = false; };
  }, []);

  return (
    <main className="profile-screen">
      <ProfileHeader title="My account" />

      <div className="profile-body">
        <div className="profile-side">
        <section className="profile-card pf2-hero">
          <button type="button" className="profile-user-button pf2-user" onClick={() => navigate('profile-edit')}>
            <GlowRing size="lg" className="pf2-ring"><span className="profile-hero-avatar">{getInitials(customerDetails?.fullName || user?.name)}</span></GlowRing>
            <span className="profile-user-copy">
              <span className="profile-user-name">{name}</span>
              <span className="profile-user-phone">{phone}</span>
            </span>
            <ChevronRight size={20} className="profile-chevron" />
          </button>
          <div className="pf2-chips">
            <button type="button" className="pf2-chip" onClick={() => navigate(report ? 'scan-report' : 'scan-intro')}>
              <Sparkles size={14} /> {report ? `${report.skinType} skin` : 'No skin scan yet'}
            </button>
            {coins !== null && (
              <button type="button" className="pf2-chip is-coins" onClick={() => navigate('wallet-home')}>
                <Coins size={14} /> {coins.toLocaleString('en-IN')} Glow Coins
              </button>
            )}
          </div>
        </section>

        <section className="profile-glow-card">
          <div className="profile-glow-top">
            <span className="profile-glow-icon"><Sparkles size={20} /></span>
            <div className="profile-glow-copy">
              <span className="profile-label">My glow profile</span>
              <h2 className="profile-card-title">{report ? `${report.skinType} skin` : 'No skin scan yet'}</h2>
            </div>
            {report && (
              <span className={report.isSample ? 'profile-pill is-muted' : 'profile-pill'}>
                {report.isSample ? 'Sample' : `${report.skinScore}/100`}
              </span>
            )}
          </div>
          <p className="profile-card-sub">
            {report
              ? report.recommendedIngredients.slice(0, 3).join(', ') || 'Open your report for routine suggestions.'
              : 'Scan your skin in the GlowVai app to build a profile and get product suggestions.'}
          </p>
          <button
            type="button"
            className="profile-text-link"
            onClick={() => navigate(report ? 'scan-report' : 'scan-intro')}
          >
            {report ? 'View skin report →' : 'Skin scan in the app →'}
          </button>
        </section>

        <p className="profile-label">My account hub</p>
        <div className="profile-tiles pf2-grid">
          <button type="button" className="profile-tile" onClick={() => navigate('orders-list')}>
            <span className="profile-tile-top"><span className="profile-tile-icon"><Package size={19} /></span></span>
            <span className="profile-tile-label">My orders</span>
            <span className="profile-tile-note">{orders.length ? countLabel(orders.length, 'order') : 'No orders yet'}</span>
          </button>
          <button type="button" className="profile-tile" onClick={() => navigate('wallet-home')}>
            <span className="profile-tile-top"><span className="profile-tile-icon"><Coins size={19} /></span></span>
            <span className="profile-tile-label">Wallet</span>
            <span className="profile-tile-note">{coins !== null ? `${coins.toLocaleString('en-IN')} Glow Coins` : 'Glow Coins'}</span>
          </button>
          <button type="button" className="profile-tile" onClick={() => navigate('address-list')}>
            <span className="profile-tile-top"><span className="profile-tile-icon"><MapPin size={19} /></span></span>
            <span className="profile-tile-label">My addresses</span>
            <span className="profile-tile-note">Where we deliver</span>
          </button>
          <button type="button" className="profile-tile" onClick={() => navigate(report ? 'scan-report' : 'scan-intro')}>
            <span className="profile-tile-top"><span className="profile-tile-icon"><ScanFace size={19} /></span></span>
            <span className="profile-tile-label">Skin reports</span>
            <span className="profile-tile-note">{skinReports.length ? countLabel(skinReports.length, 'report') : 'Scan in the app'}</span>
          </button>
          <button type="button" className="profile-tile" onClick={() => navigate('profile-referrals')}>
            <span className="profile-tile-top"><span className="profile-tile-icon"><Gift size={19} /></span></span>
            <span className="profile-tile-label">Refer friends</span>
            <span className="profile-tile-note">Share GlowVai</span>
          </button>
          <button type="button" className="profile-tile" onClick={() => navigate('profile-support')}>
            <span className="profile-tile-top"><span className="profile-tile-icon"><HelpCircle size={19} /></span></span>
            <span className="profile-tile-label">Help & support</span>
            <span className="profile-tile-note">We are here to help</span>
          </button>
        </div>
        </div>

        <div className="profile-main">
        <p className="profile-label">Recent order</p>
        <section className="profile-card">
          {recentOrder ? (
            <button type="button" className="profile-ticket-button" onClick={() => navigate('orders-detail', { orderId: recentOrder.orderId })}>
              <span className="profile-ticket-top">
                <span className="profile-pill">{orderStatusLabel(recentOrder.status)}</span>
                <span className="profile-ticket-meta">{formatRupee(orderTotal(recentOrder))}</span>
              </span>
              <span className="profile-ticket-title">
                {recentOrder.items[0]?.title ?? 'Order'}
                {recentOrder.items.length > 1 ? ` + ${recentOrder.items.length - 1} more` : ''}
              </span>
              <span className="profile-text-link">View order →</span>
            </button>
          ) : (
            <div className="profile-empty-block">
              <span className="profile-empty-icon"><Package size={24} /></span>
              <h3 className="profile-empty-title">No orders yet</h3>
              <p className="profile-empty">Your recent order will show up here.</p>
              <button type="button" className="profile-button is-primary" onClick={() => navigate('shop-home')}>Start shopping</button>
            </div>
          )}
        </section>

        <p className="profile-label">Account settings</p>
        <section className="profile-card">
          <ProfileListItem icon={<Heart size={18} />} title="Wishlist" value={wishlist.length ? `${wishlist.length} saved` : undefined} onClick={() => navigate('shop-wishlist')} />
          <ProfileListItem icon={<Bell size={18} />} title="Notifications" value={unread > 0 ? String(unread) : undefined} onClick={() => navigate('notifications-list')} />
          <ProfileListItem icon={<ShieldCheck size={18} />} title="Privacy and security" note="Your data, consent and account deletion" onClick={() => navigate('privacy-center')} />
          <ProfileListItem icon={<Settings size={18} />} title="Settings & privacy" onClick={() => navigate('profile-settings')} />
        </section>
        </div>
      </div>
    </main>
  );
};
