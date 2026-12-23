import { useEffect, useSyncExternalStore } from 'react';
import { CACHE_TTL_MS } from '../../shop/availability/availabilityRules';
import { areaCheck, type AreaView } from './areaCheck';

const onServer = (): AreaView => SERVER_VIEW;
const SERVER_VIEW: AreaView = { state: 'checking' };

/** Whether we deliver to this pincode right now, asked when it changes and when the customer comes back to the tab. */
export function useAreaCheck(pincode: string | null | undefined): AreaView {
  useEffect(() => {
    const ask = () => {
      if (document.visibilityState !== 'hidden') void areaCheck.request(pincode);
    };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => document.removeEventListener('visibilitychange', ask);
  }, [pincode]);
  const view = useSyncExternalStore(areaCheck.subscribe, () => areaCheck.get(pincode), onServer);
  // A "no" stops checkout and a failed check settles nothing, so both are asked again about once a minute while on screen.
  const waiting = view.state === 'unserved' || view.state === 'unknown';
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState !== 'hidden') void areaCheck.request(pincode);
    }, CACHE_TTL_MS + 1000);
    return () => clearInterval(timer);
  }, [waiting, pincode]);
  return view;
}
