import { describe, it, expect } from 'vitest';
import { showsStaffTabBar, staffTabForUrl } from './staff-tab-bar.component';

describe('Staff tab bar routing', () => {
  it('should show on every staff screen', () => {
    for (const url of ['/staff/dashboard', '/staff/visits', '/staff/visits/a1', '/staff/visits/a1/items/i1/measure', '/staff/notifications', '/staff/profile']) {
      expect(showsStaffTabBar(url)).toBe(true);
    }
    for (const url of ['/tailor/dashboard', '/partner/staff', '/home', '/login']) {
      expect(showsStaffTabBar(url)).toBe(false);
    }
  });

  it('should light up the parent tab on sub-pages', () => {
    expect(staffTabForUrl('/staff/dashboard')).toBe('dashboard');
    expect(staffTabForUrl('/staff/notifications')).toBe('dashboard');
    expect(staffTabForUrl('/staff/visits')).toBe('jobs');
    expect(staffTabForUrl('/staff/visits?tab=assigned')).toBe('jobs');
    expect(staffTabForUrl('/staff/visits?tab=submitted')).toBe('completed');
    expect(staffTabForUrl('/staff/visits/a1/items/i1/measure')).toBe('jobs');
    expect(staffTabForUrl('/staff/completed')).toBe('completed');
    expect(staffTabForUrl('/staff/profile')).toBe('profile');
  });
});
