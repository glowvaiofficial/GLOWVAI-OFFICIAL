import React from 'react';
import { PackageSearch, RefreshCw } from 'lucide-react';
import { useCatalogReady } from '../../../core/data/indianSkincareCatalog';
import { useProductFeedStatus } from '../../../core/services/productFeed';

// What a screen shows before the product list has arrived: loading, or the failed load with a retry. Null once it is here,
// so an empty or "not found" message is only ever shown for a real answer.
export function useCatalogWait(): React.ReactElement | null {
  const ready = useCatalogReady();
  const failed = useProductFeedStatus((s) => s.error);
  const retry = useProductFeedStatus((s) => s.retry);
  if (ready) return null;
  return (
    <div className="shop-empty" role="status" aria-busy={!failed}>
      <span className="shop-empty-icon">
        <PackageSearch size={24} aria-hidden="true" />
      </span>
      {failed ? (
        <>
          <h3>We couldn't load the products</h3>
          <p>Check your connection and try again.</p>
          <button type="button" className="shop-btn-primary" onClick={retry}>
            <RefreshCw size={16} aria-hidden="true" /> Try again
          </button>
        </>
      ) : (
        <p>Loading products…</p>
      )}
    </div>
  );
}
