import React from 'react';
import type { ShopOrder } from '../../../core/services/shopApi';

// The one timeline for an order that is still going: placed, packed, on the way, delivered. It only shows where the saved
// status already is; no time is worked out from it.
const PROGRESS_STEPS = ['Placed', 'Packed', 'On the way', 'Delivered'];
const progressStep = (status: string): number => {
  const value = String(status).toUpperCase();
  if (value.includes('DELIVERED')) return 4;
  if (value.includes('DELIVERY_FAILED')) return 3;
  if (value.includes('OUT_FOR') || value.includes('DISPATCH') || value.includes('PICKED') || value.includes('TRANSIT') || value.includes('ARRIV')) return 3;
  if (value.includes('PACK') || value.includes('ACCEPT') || value.includes('READY') || value.includes('ASSIGN')) return 2;
  return 1;
};

export const OrderProgressStrip: React.FC<{ order: ShopOrder }> = ({ order }) => {
  const step = progressStep(order.status);
  return (
    <ol className="orders-strip" aria-label={`Order progress: ${PROGRESS_STEPS[step - 1]}`}>
      {PROGRESS_STEPS.map((label, index) => (
        <li key={label} className={index + 1 < step ? 'is-done' : index + 1 === step ? 'is-current' : ''}>
          <span className="orders-strip-bar" aria-hidden="true" />
          <span className="orders-strip-label">{label}</span>
        </li>
      ))}
    </ol>
  );
};
