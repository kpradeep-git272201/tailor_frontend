import { Pipe, PipeTransform } from '@angular/core';
import { fromMinorUnits } from '../../core/utils/bag-pricing.utils';

const WHOLE = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const PAISE = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Money from the API (integer minor units): "₹1,234" for whole rupees, "₹1,234.50" otherwise. */
export function formatMinor(minor: number | null | undefined): string {
  if (minor === null || minor === undefined) return '';
  const rupees = fromMinorUnits(minor);
  return `₹${(minor % 100 === 0 ? WHOLE : PAISE).format(rupees)}`;
}

@Pipe({ name: 'money', standalone: true })
export class MoneyPipe implements PipeTransform {
  public transform(minor: number | null | undefined): string {
    return formatMinor(minor);
  }
}
