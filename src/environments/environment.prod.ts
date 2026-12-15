export const environment = {
  production: true,
  /** See environment.ts. Set dataSource 'http' and the production baseUrl once the backend is live. */
  api: {
    dataSource: 'mock' as 'mock' | 'http',
    baseUrl: '/api/v1',
    mockBaseUrl: 'assets/mock-api',
    mockLatencyMs: 350,
    timeoutMs: 20000,
    /**
     * Demo sign-in on the mock data (any valid mobile number, test OTP 123456): no backend sends
     * real OTPs yet. Turn off together with dataSource 'http' once the backend is live.
     */
    testLogin: true,
  },
};
