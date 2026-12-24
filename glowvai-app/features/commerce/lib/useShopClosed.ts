import { useEffect, useState } from 'react';
import { isShopOpen } from '../../../../lib/shop/slots';

// True outside shop hours (IST). Looked at again every 20 seconds, so an open page follows opening and closing by itself.
// The server decides in the end: it refuses an order outside shop hours whatever this device's clock says.
export function useShopClosed(): boolean {
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    const look = () => setClosed(!isShopOpen(Date.now()));
    look();
    const timer = window.setInterval(look, 20_000);
    return () => window.clearInterval(timer);
  }, []);
  return closed;
}
