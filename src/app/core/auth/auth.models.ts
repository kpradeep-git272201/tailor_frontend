/**
 * What a signed-in user is acting as. One account can hold several roles.
 * `staff`: measurement staff a tailor sends to customers (a sub-role managed by the tailor).
 */
export type UserRole = 'customer' | 'tailor' | 'staff';

export const USER_ROLES: readonly UserRole[] = ['customer', 'tailor', 'staff'];

/** Why an account cannot act as a role (403). */
export const ROLE_MISSING_MESSAGE: Record<UserRole, string> = {
  customer: 'This account cannot shop as a customer.',
  tailor: 'This account is not registered as a tailor.',
  staff: 'This account is not registered as measurement staff.',
};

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
  isProfileComplete: boolean;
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
