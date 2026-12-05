/**
 * Every backend endpoint, relative to `ApiConfig.baseUrl`. Data sources build URLs
 * only from here, so a changed path is a one-line change.
 */
const enc = encodeURIComponent;

export const API_ENDPOINTS = {
  auth: {
    requestOtp: '/auth/otp',
    verifyOtp: '/auth/otp/verify',
    /** Switch the session's active role (customer / tailor). */
    activeRole: '/auth/session/role',
  },
  tailor: {
    me: '/tailor/me',
    availability: '/tailor/me/availability',
    pricing: '/tailor/me/pricing',
    pricingItem: (articleId: string) => `/tailor/me/pricing/${enc(articleId)}`,
    lookups: '/tailor/lookups',
    orders: '/tailor/orders',
    order: (id: string) => `/tailor/orders/${enc(id)}`,
    accept: (id: string) => `/tailor/orders/${enc(id)}/accept`,
    reject: (id: string) => `/tailor/orders/${enc(id)}/reject`,
    status: (id: string) => `/tailor/orders/${enc(id)}/status`,
    trial: (id: string) => `/tailor/orders/${enc(id)}/trial`,
    measurements: (id: string) => `/tailor/orders/${enc(id)}/measurements`,
    earningsSummary: '/tailor/earnings/summary',
    transactions: '/tailor/earnings/transactions',
    notifications: '/tailor/notifications',
    notificationsRead: '/tailor/notifications/read',
  },
} as const;
