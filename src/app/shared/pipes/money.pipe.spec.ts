import { describe, it, expect } from 'vitest';
import { MoneyPipe, formatMinor } from './money.pipe';

describe('formatMinor', () => {
  it('should show whole rupees without paise and other amounts with two decimals', () => {
    expect(formatMinor(159_800)).toBe('₹1,598');
    expect(formatMinor(179_820)).toBe('₹1,798.20');
    expect(formatMinor(5)).toBe('₹0.05');
    expect(formatMinor(0)).toBe('₹0');
  });

  it('should show nothing for a missing amount', () => {
    expect(formatMinor(null)).toBe('');
    expect(new MoneyPipe().transform(undefined)).toBe('');
  });
});
