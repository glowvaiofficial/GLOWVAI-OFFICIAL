import { ArrowLeft } from 'lucide-react';
import { useApp } from '../../context/useApp';
import { COSMETIC_NOTE } from '../auth/components/CosmeticNote';

interface RecHeaderProps {
  title: string;
  eyebrow?: string;
}

// Shared header for the routine and ingredient guides: back button, small eyebrow and the page title.
export const RecHeader = ({ title, eyebrow }: RecHeaderProps) => {
  const { goBack } = useApp();
  return (
    <header className="gva-pagehead">
      <button type="button" className="gva-iconbtn" onClick={goBack} aria-label="Go back">
        <ArrowLeft size={20} strokeWidth={2.2} />
      </button>
      <div className="gva-pagehead-text">
        {eyebrow && <span className="gva-eyebrow">{eyebrow}</span>}
        <h1 className="gva-pagehead-title">{title}</h1>
        <p className="gva-pagehead-sub">{COSMETIC_NOTE}</p>
      </div>
    </header>
  );
};
