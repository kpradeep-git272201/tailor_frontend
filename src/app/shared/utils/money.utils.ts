/**
 * Money helpers. The API sends amounts as integer minor units (paise);
 * the app works in major units (₹).
 */

/** ₹ → paise (integer). Non-finite or negative amounts count as 0. */
export function toMinorUnits(amount: number): number {
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : 0;
}

/** paise → ₹ */
export function fromMinorUnits(minor: number): number {
  return minor / 100;
}
