import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import ordersFixture from './fixtures/mock-api/tailor/orders.json';
import meFixture from '../../assets/mock-api/tailor/me.json';
import lookupsFixture from '../../assets/mock-api/tailor/lookups.json';
import staffFixture from '../../assets/mock-api/measurements/staff.json';
import assignmentsFixture from './fixtures/mock-api/measurements/assignments.json';
import recordsFixture from './fixtures/mock-api/measurements/records.json';
import choicesFixture from '../../assets/mock-api/measurements/method-choices.json';
import partnersFixture from '../../assets/mock-api/measurements/partner-companies.json';
import partnerRequestsFixture from '../../assets/mock-api/measurements/partner-requests.json';
import remeasurementsFixture from '../../assets/mock-api/measurements/remeasurement-requests.json';
import historyFixture from '../../assets/mock-api/measurements/status-history.json';
import measurementNotificationsFixture from '../../assets/mock-api/measurements/notifications.json';
import guidesFixture from '../../assets/mock-data/measurements/measurement-guides.json';
import loginFixture from '../../assets/mock-data/auth/login.json';
import templatesFixture from '../../assets/mock-data/measurements/measurement-templates.json';
import workflowSettingsFixture from '../../assets/mock-data/settings/workflow-settings.json';
import calendarFixture from '../../assets/mock-data/settings/working-calendar.json';
import workloadFixture from '../../assets/mock-data/tailors/tailor-workload.json';
import standardsFixture from '../../assets/mock-data/articles/article-stitching-master.json';
import notificationsFixture from './fixtures/mock-api/tailor/notifications.json';
import transactionsFixture from './fixtures/mock-api/tailor/earnings/transactions.json';
import e401 from '../../assets/mock-api/errors/401.json';
import e403 from '../../assets/mock-api/errors/403.json';
import e404 from '../../assets/mock-api/errors/404.json';
import e409 from '../../assets/mock-api/errors/409.json';
import e422 from '../../assets/mock-api/errors/422.json';
import e500 from '../../assets/mock-api/errors/500.json';
import capacityFixture from '../../assets/mock-data/tailors/tailor-capacity.json';
import pricingFixture from '../../assets/mock-data/tailors/tailor-pricing.json';
import articlesFixture from '../../assets/mock-data/articles/articles.json';
import tailorsFixture from '../../assets/mock-data/tailors/tailors.json';
import usersFixture from '../../assets/mock-api/auth/users.json';
import mediaFixture from '../../assets/mock-api/media/images.json';
import profilesFixture from '../../assets/mock-api/tailor/profiles.json';
import shopsFixture from '../../assets/mock-api/tailor/shops.json';
import tailorAccountsFixture from '../../assets/mock-api/tailor/accounts.json';
import registrationSettingsFixture from '../../assets/mock-api/tailor/registration-settings.json';
import statesFixture from '../../assets/mock-data/settings/india-states.json';
import { ApiConfig } from '../core/api/api.config';

/**
 * Test helper: an HttpClient stand-in that serves the mock fixture files, so specs run the
 * mock data sources exactly as the app does (no latency). Master data comes from src/assets;
 * the transactional sample data (tailor orders, records, assignments, notifications, earnings)
 * comes from ./fixtures — the app itself ships those empty for fresh testing.
 */
export const MOCK_FILES: Record<string, unknown> = {
  'assets/mock-api/tailor/orders.json': ordersFixture,
  'assets/mock-api/tailor/me.json': meFixture,
  'assets/mock-api/tailor/lookups.json': lookupsFixture,
  'assets/mock-api/measurements/staff.json': staffFixture,
  'assets/mock-api/measurements/assignments.json': assignmentsFixture,
  'assets/mock-api/measurements/records.json': recordsFixture,
  'assets/mock-api/measurements/method-choices.json': choicesFixture,
  'assets/mock-api/measurements/partner-companies.json': partnersFixture,
  'assets/mock-api/measurements/partner-requests.json': partnerRequestsFixture,
  'assets/mock-api/measurements/remeasurement-requests.json': remeasurementsFixture,
  'assets/mock-api/measurements/status-history.json': historyFixture,
  'assets/mock-api/measurements/notifications.json': measurementNotificationsFixture,
  'assets/mock-data/measurements/measurement-guides.json': guidesFixture,
  'assets/mock-data/auth/login.json': loginFixture,
  'assets/mock-data/measurements/measurement-templates.json': templatesFixture,
  'assets/mock-data/settings/workflow-settings.json': workflowSettingsFixture,
  'assets/mock-data/settings/working-calendar.json': calendarFixture,
  'assets/mock-data/tailors/tailor-workload.json': workloadFixture,
  'assets/mock-data/articles/article-stitching-master.json': standardsFixture,
  'assets/mock-api/tailor/notifications.json': notificationsFixture,
  'assets/mock-api/tailor/earnings/transactions.json': transactionsFixture,
  'assets/mock-api/errors/401.json': e401,
  'assets/mock-api/errors/403.json': e403,
  'assets/mock-api/errors/404.json': e404,
  'assets/mock-api/errors/409.json': e409,
  'assets/mock-api/errors/422.json': e422,
  'assets/mock-api/errors/500.json': e500,
  'assets/mock-data/tailors/tailor-capacity.json': capacityFixture,
  'assets/mock-api/auth/users.json': usersFixture,
  'assets/mock-api/media/images.json': mediaFixture,
  'assets/mock-api/tailor/profiles.json': profilesFixture,
  'assets/mock-api/tailor/shops.json': shopsFixture,
  'assets/mock-api/tailor/accounts.json': tailorAccountsFixture,
  'assets/mock-api/tailor/registration-settings.json': registrationSettingsFixture,
  'assets/mock-data/settings/india-states.json': statesFixture,
  'assets/mock-data/tailors/tailor-pricing.json': pricingFixture,
  'assets/mock-data/articles/articles.json': articlesFixture,
  'assets/mock-data/tailors/tailors.json': tailorsFixture,
};

/** Serves the real fixture files, like the dev server does. */
export const fixtureHttp = {
  get: (url: string) =>
    url in MOCK_FILES ? of(structuredClone(MOCK_FILES[url])) : throwError(() => new HttpErrorResponse({ status: 404, statusText: 'Not Found', url })),
};

export const TEST_API_CONFIG: ApiConfig = { dataSource: 'mock', baseUrl: '/api/v1', mockBaseUrl: 'assets/mock-api', mockLatencyMs: 0, timeoutMs: 20000, testLogin: true };

/** Saves a signed-in session (default: the test tailor, acting as tailor). */
export function setTestSession(overrides: { roles?: string[]; activeRole?: string | null; userId?: string; expiresAt?: string } = {}): void {
  localStorage.setItem(
    'tailor_app_session',
    JSON.stringify({
      token: 'mock.token',
      expiresAt: overrides.expiresAt ?? new Date(Date.now() + 3_600_000).toISOString(),
      activeRole: overrides.activeRole === undefined ? 'tailor' : overrides.activeRole,
      user: {
        id: overrides.userId ?? 'usr_tailor_99999',
        mobileNumber: '9999999999',
        countryCode: '+91',
        name: 'Test',
        email: '',
        isProfileComplete: true,
        createdAt: '2026-10-17T08:00:00Z',
        roles: overrides.roles ?? ['customer', 'tailor'],
      },
    })
  );
}

