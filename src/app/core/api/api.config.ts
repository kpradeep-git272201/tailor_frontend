import { InjectionToken } from '@angular/core';
import { environment } from '../../../environments/environment';

/** Where the data comes from. 'mock' reads src/assets/mock-api; 'http' calls `baseUrl`. */
export type ApiDataSource = 'mock' | 'http';

export interface ApiConfig {
  dataSource: ApiDataSource;
  /** Backend base URL including the version, e.g. https://api.example.com/api/v1 */
  baseUrl: string;
  /** Folder of the mock API fixtures (response envelopes). */
  mockBaseUrl: string;
  /** Simulated network latency of the mock data source, in ms. */
  mockLatencyMs: number;
  /** Client request timeout, in ms. */
  timeoutMs: number;
  /**
   * DEVELOPMENT ONLY — the mock login accepts the test accounts and test OTP of
   * assets/mock-data/auth/login.json. false in production builds: the mock login refuses
   * every sign-in (production authenticates against the backend, dataSource 'http').
   * Optional: absent counts as false.
   */
  testLogin?: boolean;
}

/**
 * API configuration, from `environment.api`. Switching to the real backend is a
 * configuration change: set `dataSource: 'http'` and `baseUrl`.
 */
export const API_CONFIG = new InjectionToken<ApiConfig>('API_CONFIG', {
  providedIn: 'root',
  factory: () => environment.api,
});
