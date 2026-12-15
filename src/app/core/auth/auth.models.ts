/**
 * What a signed-in user is acting as. One account can hold several roles; roles are
 * granted by the server only (registration, or an employer's staff invitation) — a
 * user can never pick a role the account does not hold.
 * - `customer` (CUSTOMER) — shops and reviews (read-only) the measurements the tailor approves;
 * - `tailor` (TAILOR) — accepts orders, manages staff, measurements, stitching;
 * - `staff` (MEASUREMENT_STAFF) — takes measurements for their employer, a tailor or a
 *   partner company (see `StaffEmployment`);
 * - `partner` (THIRD_PARTY_COMPANY) — admin of a third-party measurement company.
 */
export type UserRole = 'customer' | 'tailor' | 'staff' | 'partner';

export const USER_ROLES: readonly UserRole[] = ['customer', 'tailor', 'staff', 'partner'];

/** The role codes of the backend contract (auth/roles.json). */
export const ROLE_CODE: Record<UserRole, 'CUSTOMER' | 'TAILOR' | 'MEASUREMENT_STAFF' | 'THIRD_PARTY_COMPANY'> = {
  customer: 'CUSTOMER',
  tailor: 'TAILOR',
  staff: 'MEASUREMENT_STAFF',
  partner: 'THIRD_PARTY_COMPANY',
};

/** Who employs a measurement staff member: a tailor (`employerId` = tailorId) or a partner company (partnerCompanyId). */
export type EmployerType = 'tailor' | 'partner';

/** Set by the server on MEASUREMENT_STAFF accounts, from the employer's invitation. */
export interface StaffEmployment {
  employerType: EmployerType;
  employerId: string;
  employerName: string;
  staffId: string;
}

/** Why an account cannot act as a role (403). */
export const ROLE_MISSING_MESSAGE: Record<UserRole, string> = {
  customer: 'This account cannot shop as a customer.',
  tailor: 'This account is not registered as a tailor.',
  staff: 'This account is not registered as measurement staff.',
  partner: 'This account is not registered as a measurement company.',
};

/** Continue as Staff without an employer's invitation for this mobile number (no staff access is granted). */
export const STAFF_NOT_INVITED_MESSAGE =
  'No staff invitation was found for this mobile number. Ask your tailor or measurement company to add you as staff, then try again.';

export interface UserProfile {
  id: string;
  mobileNumber: string;
  countryCode: string;
  name: string;
  email: string;
  /** Profile photo (URL, or a data URL until uploads exist); null/missing = no photo. */
  photoUrl?: string | null;
  /** Roles granted to the account. Missing in sessions saved before roles existed: treated as ['customer']. */
  roles?: UserRole[];
  /** MEASUREMENT_STAFF only: the employer that invited the user (resolved by the server). */
  employment?: StaffEmployment | null;
  isProfileComplete: boolean;
  /** Mock only: an account created or changed on this device (new number, self-registered role); the dev reset removes it. */
  selfRegistered?: boolean;
  createdAt: string;
}

export interface AuthSession {
  token: string;
  refreshToken?: string | null;
  user: UserProfile;
  /** ISO 8601 UTC timestamp. */
  expiresAt: string;
  /**
   * The role chosen after login (Role selection). null until chosen.
   * Missing in sessions saved before roles existed: treated as 'customer'.
   */
  activeRole?: UserRole | null;
}

/**
 * auth/login.json — configuration of the MOCK auth server only (test OTP and
 * test accounts). The real backend has no such file.
 */
export interface AuthMockData {
  countryCode: string;
  testOtp: string;
  otpResendCooldownSeconds: number;
  otpExpiresInSeconds: number;
  mockSessionDurationSeconds: number;
  accounts: { mobileNumber: string; user: UserProfile }[];
}

/* ------------------------------------------------------------ API contracts */

/** POST /auth/otp request. */
export interface OtpRequestPayload {
  countryCode: string;
  mobileNumber: string;
}

/** POST /auth/otp → data. */
export interface OtpChallengeDto {
  cooldownSeconds: number;
  expiresInSeconds: number;
  /** Mock/dev servers only: the OTP to type. Never sent in production. */
  devHintOtp?: string;
}

/** POST /auth/otp/verify request. */
export interface OtpVerifyPayload {
  countryCode: string;
  mobileNumber: string;
  otp: string;
}

/** POST /auth/otp/verify → data. */
export interface AuthTokensDto {
  accessToken: string;
  refreshToken: string;
  /** ISO 8601 UTC. */
  expiresAt: string;
  user: UserProfile;
}

/** PUT /auth/session/role request. */
export interface ActiveRoleRequest {
  role: UserRole;
}

/** PUT /auth/session/role → data: a token scoped to the role. */
export interface ActiveRoleDto {
  activeRole: UserRole;
  accessToken: string;
  expiresAt: string;
}

/* ------------------------------------------------------------ Page results */

export interface OtpRequestResponse {
  success: boolean;
  message: string;
  cooldownSeconds: number;
  devHintOtp?: string;
}

export interface AuthResponse {
  success: boolean;
  message: string;
  session?: AuthSession;
}
