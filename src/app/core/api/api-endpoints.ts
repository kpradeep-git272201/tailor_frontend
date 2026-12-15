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
    /** Self-service registration of a role on the signed-in account (customer; tailor comes with the tailor profile). */
    roles: '/auth/roles',
  },
  /** The signed-in user's tailor registration / profile (no tailor id in the path: always the caller's own). */
  tailorProfile: {
    me: '/tailor-profile/me',
    draft: '/tailor-profile/me/draft',
    submit: '/tailor-profile/me/submit',
  },
  /** Image uploads (multipart); the response holds the storage URL. */
  media: {
    images: '/media/images',
    image: (id: string) => `/media/images/${enc(id)}`,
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
    partners: '/tailor/partners',
    partnerRequest: (id: string) => `/tailor/orders/${enc(id)}/partner-request`,
    partnerRequestCancel: (id: string) => `/tailor/orders/${enc(id)}/partner-request/cancel`,
    remeasurementAccept: (id: string, requestId: string) => `/tailor/orders/${enc(id)}/remeasurements/${enc(requestId)}/accept`,
    /** Only the order's tailor approves measurements or asks for a correction. */
    measurementApprove: (id: string, recordId: string) => `/tailor/orders/${enc(id)}/measurements/${enc(recordId)}/approve`,
    measurementCorrection: (id: string, recordId: string) => `/tailor/orders/${enc(id)}/measurements/${enc(recordId)}/correction`,
    selfJob: (id: string) => `/tailor/orders/${enc(id)}/self-measurement`,
    selfDraft: (id: string, itemId: string) => `/tailor/orders/${enc(id)}/self-measurement/items/${enc(itemId)}/measurements`,
    selfSubmit: (id: string, itemId: string) => `/tailor/orders/${enc(id)}/self-measurement/items/${enc(itemId)}/measurements/submit`,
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
    reschedule: (tailorOrderId: string) => `/measurements/orders/${enc(tailorOrderId)}/reschedule`,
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
  /**
   * Staff management of the signed-in employer: `scope` is `tailor` or `partner`
   * (/tailor/staff…, /partner/staff…). The employer comes from the token, never from the client.
   */
  staffManagement: {
    list: (scope: string) => `/${scope}/staff/members`,
    member: (scope: string, id: string) => `/${scope}/staff/members/${enc(id)}`,
    status: (scope: string, id: string) => `/${scope}/staff/members/${enc(id)}/status`,
  },
  /** Third-party measurement company (THIRD_PARTY_COMPANY). */
  partner: {
    dashboard: '/partner/dashboard',
    company: '/partner/company',
    requests: '/partner/requests',
    accept: (id: string) => `/partner/requests/${enc(id)}/accept`,
    decline: (id: string) => `/partner/requests/${enc(id)}/decline`,
    assign: (id: string) => `/partner/requests/${enc(id)}/assign`,
    jobs: '/partner/jobs',
    staff: '/partner/staff',
  },
  /** Measurement notifications of the signed-in user (for the active role). */
  measurementNotifications: {
    list: '/me/notifications/measurements',
    read: '/me/notifications/measurements/read',
  },
} as const;
