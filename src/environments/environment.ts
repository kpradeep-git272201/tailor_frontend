// This file can be replaced during build by using the `fileReplacements` array.
// `ng build` replaces `environment.ts` with `environment.prod.ts`.
// The list of file replacements can be found in `angular.json`.

export const environment = {
  production: false,
  /**
   * Data source of the API-backed services (auth, tailor portal).
   * To use the backend: dataSource 'http' and the real baseUrl. Nothing else changes.
   */
  api: {
    dataSource: 'mock' as 'mock' | 'http',
    baseUrl: '/api/v1',
    mockBaseUrl: 'assets/mock-api',
    mockLatencyMs: 350,
    timeoutMs: 20000,
    /** Development only: the mock test accounts + test OTP (see docs/ORDER_MEASUREMENT_WORKFLOW_DOCUMENTATION.md). */
    testLogin: true,
  },
};
