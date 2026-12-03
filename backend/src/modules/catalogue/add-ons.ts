import type { AddOnFees } from '../settings/settings.js';
import { type AddOn, ADD_ONS } from './product.model.js';

const LABELS: Record<AddOn, string> = { fallPico: 'Fall & Pico', underskirt: 'Underskirt' };

export interface OfferedAddOn {
  id: AddOn;
  label: string;
  fee: number;
}

/** The add-ons a product offers: switched on for it, and with a fee in the settings. */
export function offeredAddOns(product: { addOns?: readonly AddOn[] }, fees: AddOnFees): OfferedAddOn[] {
  return ADD_ONS.flatMap((id) => {
    const fee = fees[id];
    return product.addOns?.includes(id) && fee !== null ? [{ id, label: LABELS[id], fee }] : [];
  });
}
