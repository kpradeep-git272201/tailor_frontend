import { describe, it, expect } from 'vitest';
import { showsTailorTabBar, tailorTabForUrl } from './tailor-tab-bar.component';

describe('Tailor tab bar routing', () => {
  it('should show on every tailor screen except profile setup', () => {
    for (const url of ['/tailor/dashboard', '/tailor/orders/o1', '/tailor/orders/o1/items/i1/review', '/tailor/staff/new', '/tailor/profile', '/tailor/pricing?x=1']) {
      expect(showsTailorTabBar(url)).toBe(true);
    }
    for (const url of ['/tailor/register', '/home', '/orders/1', '/staff/dashboard', '/login']) {
      expect(showsTailorTabBar(url)).toBe(false);
    }
  });

  it('should light up the parent tab on sub-pages', () => {
    expect(tailorTabForUrl('/tailor/dashboard')).toBe('dashboard');
    expect(tailorTabForUrl('/tailor/notifications')).toBe('dashboard');
    expect(tailorTabForUrl('/tailor/orders/o1/items/i1/measure')).toBe('orders');
    expect(tailorTabForUrl('/tailor/work')).toBe('work');
    expect(tailorTabForUrl('/tailor/earnings')).toBe('earnings');
    expect(tailorTabForUrl('/tailor/staff/s1/edit')).toBe('menu');
    expect(tailorTabForUrl('/tailor/availability')).toBe('menu');
  });
});
