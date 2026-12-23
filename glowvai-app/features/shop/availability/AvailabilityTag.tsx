import React from 'react';
import { CARD_TAG } from './availabilityRules';
import './availability.css';

// Takes the place of a card's Add button. `className` is that button's own class, so the tag has the same size and spot
// and nothing on the card moves. Taps go through it to the card.
export const AvailabilityTag: React.FC<{ className: string }> = ({ className }) => <span className={`${className} gva-tag`}>{CARD_TAG}</span>;
