import React from 'react';
import { Moon } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useShopClosed } from '../../features/commerce/lib/useShopClosed';
import { STORE_CLOSED_TITLE } from '../../../lib/shop/slots';
import { showsWebHeader } from './navGroups';

// At night, under the header: the stores are closed, and an order placed now is delivered in the morning. The checkout
// screens say it themselves, so the bar is left off there.
export const StoresClosedBar: React.FC = () => {
  const { currentScreen } = useApp();
  const closed = useShopClosed();
  if (!closed || !showsWebHeader(currentScreen)) return null;
  return (
    <p role="status" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, margin: 0, padding: '9px 16px', background: '#eef0fe', color: '#2b3590', fontSize: 13, fontWeight: 600, lineHeight: 1.4 }}>
      <Moon size={16} aria-hidden="true" style={{ flex: 'none' }} />
      <span><b>{STORE_CLOSED_TITLE}.</b> Open at 9 am. Order now for delivery in the morning.</span>
    </p>
  );
};
