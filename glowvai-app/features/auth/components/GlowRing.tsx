import React from 'react';

// The GlowVai glow ring: a thin luminous blue ring around a round "lens". Decorative; the content inside carries the meaning.
export const GlowRing: React.FC<{ size?: 'sm' | 'md' | 'lg' | 'xl'; spin?: boolean; className?: string; children?: React.ReactNode }> = ({ size = 'md', spin = false, className = '', children }) => (
  <span className={`gva-ring gva-ring-${size}${spin ? ' is-spin' : ''}${className ? ` ${className}` : ''}`} aria-hidden="true">
    {children}
  </span>
);

// A circular progress ring for guided steps. The numbers come from the screen: nothing is invented here.
export const StepRing: React.FC<{ done: number; total: number; children?: React.ReactNode }> = ({ done, total, children }) => {
  const pct = total > 0 ? Math.max(0, Math.min(100, Math.round((done / total) * 100))) : 0;
  return (
    <span className="gva-stepring" aria-hidden="true">
      <svg viewBox="0 0 48 48" focusable="false">
        <circle className="gva-stepring-track" cx="24" cy="24" r="20" />
        <circle className="gva-stepring-fill" cx="24" cy="24" r="20" pathLength={100} strokeDasharray={`${pct} 100`} />
      </svg>
      <span className="gva-stepring-num">{children}</span>
    </span>
  );
};
