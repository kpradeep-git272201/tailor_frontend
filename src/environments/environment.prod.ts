export const environment = {
  production: true,
  /** See environment.ts. Set dataSource 'http' and the production baseUrl once the backend is live. */
  api: {
    dataSource: 'mock' as 'mock' | 'http',
    baseUrl: '/api/v1',
    mockBaseUrl: 'assets/mock-api',
    mockLatencyMs: 350,
    timeoutMs: 20000,
    /** Never enable in production: test accounts and the test OTP are for development only. */
    testLogin: false,
  },
};
