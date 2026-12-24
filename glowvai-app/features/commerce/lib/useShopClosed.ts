import { useEffect, useState } from 'react';
import { isShopOpen } from '../../../../lib/shop/slots';

// True outside shop hours (IST). Looked at again every 20 seconds, so an open page follows opening and closing by itself.
// Only a note: orders are taken at any hour, and the server decides when they go to the stores.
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
