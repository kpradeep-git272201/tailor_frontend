/**
 * Every backend endpoint, relative to `ApiConfig.baseUrl`. Data sources build URLs
 * only from here, so a changed path is a one-line change.
 */
const enc = encodeURIComponent;

export const API_ENDPOINTS = {
  auth: {
    requestOtp: '/auth/otp',
    verifyOtp: '/auth/otp/verify',
    /** Switch the session's active role (customer / tailor / staff). */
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
    staff: '/tailor/staff',
    measurementWorkflow: (id: string) => `/tailor/orders/${enc(id)}/measurement-workflow`,
    measurementAssignment: (id: string) => `/tailor/orders/${enc(id)}/measurement-assignment`,
    measurementVisits: (id: string) => `/tailor/orders/${enc(id)}/measurement-visits`,
    earningsSummary: '/tailor/earnings/summary',
    transactions: '/tailor/earnings/transactions',
    notifications: '/tailor/notifications',
    notificationsRead: '/tailor/notifications/read',
  },
  /** The customer's side of the measurement workflow. */
  measurements: {
    orders: '/measurements/orders',
    order: (tailorOrderId: string) => `/measurements/orders/${enc(tailorOrderId)}`,
    method: (tailorOrderId: string, itemId: string) => `/measurements/orders/${enc(tailorOrderId)}/items/${enc(itemId)}/method`,
    approve: (recordId: string) => `/measurements/records/${enc(recordId)}/approve`,
    correction: (recordId: string) => `/measurements/records/${enc(recordId)}/correction`,
  },
  /** Measurement staff (only their own assignments). */
  staff: {
    assignments: '/staff/assignments',
    assignment: (id: string) => `/staff/assignments/${enc(id)}`,
    visits: (id: string) => `/staff/assignments/${enc(id)}/visits`,
    confirmVisit: (id: string) => `/staff/assignments/${enc(id)}/visit/confirm`,
    startVisit: (id: string) => `/staff/assignments/${enc(id)}/visit/start`,
    draft: (id: string, itemId: string) => `/staff/assignments/${enc(id)}/items/${enc(itemId)}/measurements`,
    submit: (id: string, itemId: string) => `/staff/assignments/${enc(id)}/items/${enc(itemId)}/measurements/submit`,
  },
} as const;
