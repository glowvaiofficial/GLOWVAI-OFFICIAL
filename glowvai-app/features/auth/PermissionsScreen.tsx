import React, { useState } from 'react';
import { ArrowRight, MapPin } from 'lucide-react';
import { useApp } from '../../context/useApp';
import { safeHapticImpact } from '../../core/utils/haptics';
import { AuthShell } from './components/AuthShell';
import { requestLocationPermission } from './authUtils';

interface PermissionToggleProps {
  icon: React.ReactNode;
  title: string;
  benefit: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

const PermissionToggle: React.FC<PermissionToggleProps> = ({ icon, title, benefit, checked, onChange }) => (
  <div className="gva-row">
    <span className="gva-lens-icon" aria-hidden="true">{icon}</span>
    <div className="gva-row-text">
      <strong>{title}</strong>
      <p>{benefit}</p>
    </div>
    <label className="gva-switch">
      <input type="checkbox" role="switch" checked={checked} onChange={(event) => onChange(event.target.checked)} aria-label={title} />
      <span aria-hidden="true" />
    </label>
  </div>
);

export const PermissionsScreen: React.FC = () => {
  const { navigate, goBack, showToast } = useApp();
  const [isLoading, setIsLoading] = useState(false);

  const [isLocationGranted, setIsLocationGranted] = useState(true);

  const handleAllowAndContinue = async () => {
    setIsLoading(true);
    safeHapticImpact();
    const denied: string[] = [];
    try {
      if (isLocationGranted && !(await requestLocationPermission())) denied.push('location');
      if (denied.length) {
        showToast(`Not allowed: ${denied.join(', ')}. You can change this in your browser settings.`);
      }
      navigate('shop-home');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSkip = () => {
    navigate('shop-home');
  };

  return (
    <AuthShell
      onBack={goBack}
      footer={
        <>
          <button type="button" className="gva-btn gva-btn-primary" onClick={handleAllowAndContinue} disabled={isLoading}>
            {isLoading ? (
              <span className="gva-spinner" aria-label="Asking for permissions" />
            ) : (
              <>
                Save & Continue
                <ArrowRight aria-hidden="true" />
              </>
            )}
          </button>
          <button type="button" className="gva-textbtn" onClick={handleSkip}>
            Skip for now and browse products
          </button>
        </>
      }
    >
      <h1 className="gva-title">Unlock Personalized Skincare</h1>
      <p className="gva-subtitle">
        GlowVAI asks your browser for a few permissions so delivery features work. Turn off any you
        do not want.
      </p>

      <section className="gva-card">
        <h2 className="gva-card-title">Why We Ask for Permissions</h2>
        <PermissionToggle
          icon={<MapPin />}
          title="Precise Location"
          benefit="Helps check whether we deliver to your area."
          checked={isLocationGranted}
          onChange={setIsLocationGranted}
        />
      </section>

    </AuthShell>
  );
};
