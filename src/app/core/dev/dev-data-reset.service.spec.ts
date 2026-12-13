import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { MOCK_DB_KEY, devResetAvailable, previewReset, runReset } from './dev-data-reset.service';

describe('Dev test-data reset', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('tailor_app_session', JSON.stringify({ token: 't', activeRole: 'customer' }));
    localStorage.setItem('tailor_app_orders', JSON.stringify([{ id: 'o1' }, { id: 'o2' }]));
    localStorage.setItem('tailor_app_bag', JSON.stringify([{ id: 'b1' }]));
    localStorage.setItem('tailor_app_addresses', JSON.stringify({ usr_1: [{ id: 'a1' }] }));
    localStorage.setItem('tailor_app_preferences', JSON.stringify({ usr_1: { language: 'en' } }));
    localStorage.setItem('tailor_app_mock_api_scenario', JSON.stringify('normal'));
    localStorage.setItem(
      MOCK_DB_KEY,
      JSON.stringify({
        'api/tailor/orders.json': { t1: { id: 't1' }, t2: { id: 't2' } },
        'api/measurements/records.json': { r1: { id: 'r1' } },
        'api/measurements/staff.json': { s_new: { id: 's_new' } },
        'tailors/tailor-pricing.json': { p1: { id: 'p1', amountMinor: 50000 } },
        'tailors/tailor-capacity.json': { c1: { id: 'c1' } },
      })
    );
  });

  afterEach(() => localStorage.clear());

  it('should preview counts without changing anything', () => {
    const before = JSON.stringify({ ...localStorage });
    const r = previewReset(localStorage);
    const count = (id: string) => r.cleared.find((l) => l.id === id)?.records;
    expect(count('tailor_app_orders')).toBe(2);
    expect(count(`${MOCK_DB_KEY} › api/tailor/orders.json`)).toBe(2);
    expect(count('tailor_app_support_tickets')).toBeNull();
    expect(r.preserved.map((l) => l.id)).toEqual(
      expect.arrayContaining(['tailor_app_preferences', `${MOCK_DB_KEY} › tailors/tailor-pricing.json`, `${MOCK_DB_KEY} › tailors/tailor-capacity.json`])
    );
    expect(JSON.stringify({ ...localStorage })).toBe(before);
  });

  it('should clear only transactional data and keep settings and master edits', () => {
    const r = runReset(localStorage);
    expect(r.totalRecords).toBe(1 /* session */ + 2 + 1 + 1 + 2 + 1 + 1);
    for (const key of ['tailor_app_session', 'tailor_app_orders', 'tailor_app_bag', 'tailor_app_addresses']) expect(localStorage.getItem(key)).toBeNull();
    expect(localStorage.getItem('tailor_app_preferences')).not.toBeNull();
    expect(localStorage.getItem('tailor_app_mock_api_scenario')).not.toBeNull();
    const db = JSON.parse(localStorage.getItem(MOCK_DB_KEY)!);
    expect(Object.keys(db).sort()).toEqual(['tailors/tailor-capacity.json', 'tailors/tailor-pricing.json']);
    expect(db['tailors/tailor-pricing.json'].p1.amountMinor).toBe(50000);
    // A second run has nothing left to clear.
    expect(runReset(localStorage).totalRecords).toBe(0);
  });

  it('should be available only with mock data and test login (never in production)', () => {
    expect(devResetAvailable({ dataSource: 'mock', testLogin: true })).toBe(true);
    expect(devResetAvailable({ dataSource: 'mock', testLogin: false })).toBe(false);
    expect(devResetAvailable({ dataSource: 'http', testLogin: true })).toBe(false);
  });
});
