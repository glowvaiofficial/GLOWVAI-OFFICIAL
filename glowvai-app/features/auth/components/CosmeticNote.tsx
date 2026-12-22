import React from 'react';

export const COSMETIC_NOTE = 'A cosmetic skin check, not a medical diagnosis.';

/** The line every screen that speaks about the skin scan carries. */
export const CosmeticNote: React.FC = () => <p className="gva-cosmetic">{COSMETIC_NOTE}</p>;
