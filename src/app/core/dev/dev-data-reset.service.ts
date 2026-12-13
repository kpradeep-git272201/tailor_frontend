import { Injectable, inject } from '@angular/core';
import { API_CONFIG, ApiConfig } from '../api/api.config';
import { MockMediaStore } from '../media/mock-media.store';

/**
 * Development only: clears the transactional / test data this device holds, so end-to-end
 * testing can start from a fresh state. Master data (articles, fabrics, prices, templates,
 * guides, settings) and the test accounts live in the JSON files and are never touched.
 *
 * What is cleared (localStorage):
 * - whole keys holding user-generated data: session, customer orders, bag, addresses,
 *   saved measurements, read notifications, support tickets;
 * - inside the mock backend's write layer (`tailor_app_mock_db`) only the transactional
 *   tables: tailor orders, earnings, notifications, measurement assignments, records,
 *   method choices, re-measurement / reschedule requests, partner requests, status history,
 *   and staff added or changed during testing (the baseline staff fixtures come back).
 *
 * - registrations made on this device (rows flagged `selfRegistered`): new sign-up accounts and
 *   role registrations, tailor profiles, shops and accounts, their public directory rows,
 *   their prices / capacity, and uploaded images (metadata and the files in IndexedDB).
 *   Edits of the seed tailor's own profile are kept (master data).
 *
 * What is kept: user preferences, the mock error scenario switch, and every other
 * mock-db table (tailor prices, availability/capacity, online status, partner companies…),
 * because those are master/configuration edits, not test transactions.
 */

/** localStorage keys holding user-generated / transactional data — removed entirely. */
export const TRANSACTIONAL_KEYS: readonly { key: string; label: string; single?: boolean }[] = [
  { key: 'tailor_app_session', label: 'Signed-in session', single: true },
  { key: 'tailor_app_orders', label: 'Customer orders (with status history)' },
  { key: 'tailor_app_bag', label: 'Shopping bag items' },
  { key: 'tailor_app_bag_tailors', label: 'Tailors chosen for bag items' },
  { key: 'tailor_app_pending_bag_action', label: 'Pending bag action (guest sign-in)', single: true },
  { key: 'tailor_app_addresses', label: 'Addresses added during testing' },
  { key: 'tailor_app_measurements', label: 'Saved measurement profiles' },
  { key: 'tailor_app_notifications_read', label: 'Customer notification read state' },
  { key: 'tailor_app_support_tickets', label: 'Support tickets' },
];

/** Kept: settings, not test data. */
export const PRESERVED_KEYS: readonly { key: string; label: string }[] = [
  { key: 'tailor_app_preferences', label: 'User preferences (notifications, language)' },
  { key: 'tailor_app_mock_api_scenario', label: 'Mock API error-scenario switch' },
];

export const MOCK_DB_KEY = 'tailor_app_mock_db';

/** Transactional tables inside the mock backend's write layer — removed. */
export const TRANSACTIONAL_TABLES: readonly { table: string; label: string }[] = [
  { table: 'api/tailor/orders.json', label: 'Tailor orders (requests, accepted, declined, lifecycle, trial, alteration, delivery)' },
  { table: 'api/tailor/earnings/transactions.json', label: 'Tailor earnings / payments' },
  { table: 'api/tailor/notifications.json', label: 'Tailor notifications' },
  { table: 'api/measurements/assignments.json', label: 'Staff assignments and visits' },
  { table: 'api/measurements/records.json', label: 'Measurement records, versions and approvals' },
  { table: 'api/measurements/method-choices.json', label: 'Measurement method choices' },
  { table: 'api/measurements/remeasurement-requests.json', label: 'Re-measurement and reschedule requests' },
  { table: 'api/measurements/partner-requests.json', label: 'Measurement company requests' },
  { table: 'api/measurements/status-history.json', label: 'Measurement status history' },
  { table: 'api/measurements/notifications.json', label: 'Measurement notifications (customer, tailor, staff)' },
  { table: 'api/measurements/staff.json', label: 'Staff added or edited during testing (baseline staff are kept)' },
];

/** Tables mixing seed rows and rows created by registrations on this device — only the `selfRegistered` rows are removed. */
export const REGISTRATION_TABLES: readonly { table: string; label: string }[] = [
  { table: 'api/auth/users.json', label: 'Accounts signed up / roles registered on this device' },
  { table: 'api/tailor/profiles.json', label: 'Tailor profiles registered on this device' },
  { table: 'api/tailor/shops.json', label: 'Tailor shops registered on this device' },
  { table: 'api/tailor/accounts.json', label: 'Tailor accounts created by registration' },
  { table: 'tailors/tailors.json', label: 'Public directory rows of registered tailors' },
  { table: 'api/media/images.json', label: 'Uploaded images (profile, logo, shop photos)' },
];

/** Per-tailor tables: rows of the tailors registered on this device are removed with them. */
const TAILOR_OWNED_TABLES = ['tailors/tailor-pricing.json', 'tailors/tailor-capacity.json'];
const MEDIA_TABLE_KEY = 'api/media/images.json';

type Row = Record<string, unknown>;
const isOwn = (row: unknown) => !!row && typeof row === 'object' && (row as Row)['selfRegistered'] === true;

/** Ids of the rows a reset removes from the mixed tables, and the registered tailors' ids. */
function registrationRows(tables: Record<string, Record<string, unknown>>): { byTable: Record<string, string[]>; tailorIds: Set<string> } {
  const byTable: Record<string, string[]> = {};
  for (const { table } of REGISTRATION_TABLES) byTable[table] = Object.entries(tables[table] ?? {}).filter(([, r]) => isOwn(r)).map(([id]) => id);
  const tailorIds = new Set(
    Object.values(tables['api/tailor/accounts.json'] ?? {})
      .filter(isOwn)
      .map((r) => String((r as Row)['tailorId']))
  );
  for (const t of TAILOR_OWNED_TABLES) byTable[t] = Object.entries(tables[t] ?? {}).filter(([, r]) => tailorIds.has(String((r as Row)?.['tailorId']))).map(([id]) => id);
  return { byTable, tailorIds };
}

export interface ResetLine {
  id: string;
  label: string;
  /** Records (array items / object entries) present; null when absent. */
  records: number | null;
}

export interface ResetReport {
  at: string;
  /** Cleared (before counts). */
  cleared: ResetLine[];
  /** Kept on purpose. */
  preserved: ResetLine[];
  totalRecords: number;
  /** Uploaded images whose files are deleted from the device's image store. */
  mediaIds?: string[];
}

/** Number of records in a stored JSON value: array length, object entry count, 1 for a scalar. */
export function recordCount(raw: string | null): number | null {
  if (raw === null) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (Array.isArray(v)) return v.length;
    if (v && typeof v === 'object') return Object.keys(v).length;
    return 1;
  } catch {
    return 1;
  }
}

function mockDbTables(storage: Storage): Record<string, Record<string, unknown>> {
  try {
    const v: unknown = JSON.parse(storage.getItem(MOCK_DB_KEY) ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, Record<string, unknown>>) : {};
  } catch {
    return {};
  }
}

/** What a reset would clear and keep, with record counts (nothing is changed). */
export function previewReset(storage: Storage, now = new Date()): ResetReport {
  const tables = mockDbTables(storage);
  const transactional = new Set(TRANSACTIONAL_TABLES.map((t) => t.table));
  const cleared: ResetLine[] = [
    ...TRANSACTIONAL_KEYS.map((k) => {
      const raw = storage.getItem(k.key);
      return { id: k.key, label: k.label, records: k.single ? (raw === null ? null : 1) : recordCount(raw) };
    }),
    ...TRANSACTIONAL_TABLES.map((t) => ({ id: `${MOCK_DB_KEY} › ${t.table}`, label: t.label, records: tables[t.table] ? Object.keys(tables[t.table]).length : null })),
    ...Object.entries(registrationRows(tables).byTable).map(([table, ids]) => ({
      id: `${MOCK_DB_KEY} › ${table}`,
      label: REGISTRATION_TABLES.find((t) => t.table === table)?.label ?? 'Prices / capacity of registered tailors',
      records: tables[table] ? ids.length : null,
    })),
  ];
  const preserved: ResetLine[] = [
    ...PRESERVED_KEYS.map((k) => ({ id: k.key, label: k.label, records: recordCount(storage.getItem(k.key)) })),
    ...Object.keys(tables)
      .filter((t) => !transactional.has(t) && !REGISTRATION_TABLES.some((r) => r.table === t))
      .map((t) => ({ id: `${MOCK_DB_KEY} › ${t}`, label: 'Master / configuration edits', records: Object.keys(tables[t] ?? {}).length })),
  ];
  return { at: now.toISOString(), cleared, preserved, totalRecords: cleared.reduce((n, l) => n + (l.records ?? 0), 0) };
}

/** Clears the transactional data only; returns the before-counts. */
export function runReset(storage: Storage, now = new Date()): ResetReport {
  const report = previewReset(storage, now);
  for (const k of TRANSACTIONAL_KEYS) storage.removeItem(k.key);
  const tables = mockDbTables(storage);
  for (const t of TRANSACTIONAL_TABLES) delete tables[t.table];
  const { byTable } = registrationRows(tables);
  const mediaIds = byTable[MEDIA_TABLE_KEY] ?? [];
  for (const [table, ids] of Object.entries(byTable)) {
    if (!tables[table]) continue;
    for (const id of ids) delete tables[table][id];
    if (!Object.keys(tables[table]).length) delete tables[table];
  }
  if (Object.keys(tables).length) storage.setItem(MOCK_DB_KEY, JSON.stringify(tables));
  else storage.removeItem(MOCK_DB_KEY);
  return { ...report, mediaIds };
}

/** The reset is offered only with mock data in a development build (test login on). */
export function devResetAvailable(config: Pick<ApiConfig, 'dataSource' | 'testLogin'>): boolean {
  return config.dataSource === 'mock' && config.testLogin === true;
}

const REPORT_KEY = 'tailor_app_dev_reset_report';

@Injectable({ providedIn: 'root' })
export class DevDataResetService {
  private readonly config = inject(API_CONFIG);
  private readonly media = inject(MockMediaStore);

  public get available(): boolean {
    return devResetAvailable(this.config);
  }

  public preview(): ResetReport {
    return previewReset(localStorage);
  }

  /**
   * Clears the data, keeps the report for the page after reload and reloads the app,
   * so no service keeps old data in memory (or writes it back).
   */
  public resetAndReload(): void {
    if (!this.available) throw new Error('Test data reset is available only in development with mock data.');
    const report = runReset(localStorage);
    sessionStorage.setItem(REPORT_KEY, JSON.stringify(report));
    // The image files of the removed uploads, then reload (also when the image store is unavailable).
    void this.media
      .delete(report.mediaIds ?? [])
      .catch(() => undefined)
      .then(() => location.replace('/dev/reset-data?done=1'));
  }

  /** The report of the reset that just ran (read once). */
  public takeLastReport(): ResetReport | null {
    const raw = sessionStorage.getItem(REPORT_KEY);
    sessionStorage.removeItem(REPORT_KEY);
    try {
      return raw ? (JSON.parse(raw) as ResetReport) : null;
    } catch {
      return null;
    }
  }
}
