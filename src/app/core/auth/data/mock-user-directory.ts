import { Injectable, inject } from '@angular/core';
import { Observable, catchError, combineLatest, map, of, take } from 'rxjs';
import { MockApi } from '../../mock/mock-api.service';
import { MockDataService } from '../../mock/mock-data.service';
import { AuthMockData, EmployerType, StaffEmployment, UserProfile, UserRole } from '../auth.models';

/** The columns of measurements/staff.json the directory needs. */
interface StaffRow {
  id: string;
  employerType: EmployerType;
  employerId: string;
  userId: string;
  name: string;
  phoneNumber: string;
  email: string | null;
  isActive: boolean;
  createdAt: string;
}

/** The columns of measurements/partner-companies.json the directory needs. */
interface PartnerRow {
  id: string;
  name: string;
  adminUserId: string;
  isActive: boolean;
}

export interface DirectoryTables {
  accounts: AuthMockData['accounts'];
  staff: StaffRow[];
  partners: PartnerRow[];
  tailorNames: Record<string, string>;
}

export const STAFF_TABLE_PATH = 'measurements/staff.json';
/** Accounts created on sign-up with a new number, and role registrations of existing accounts (the user record as the server keeps it). */
export const USERS_TABLE_PATH = 'auth/users.json';
export const PARTNERS_TABLE_PATH = 'measurements/partner-companies.json';

/**
 * MOCK BACKEND ONLY — role resolution of the simulated auth server. The roles of an
 * account come from the server's own records, never from the client:
 * - CUSTOMER / TAILOR / THIRD_PARTY_COMPANY from the account (auth/login.json); the
 *   partner role only while the account administers an active partner company;
 * - MEASUREMENT_STAFF only from an active staff record created by an employer's invitation
 *   (measurements/staff.json, with this device's writes), with its employer.
 * A staff member invited with a new mobile number gets an account here.
 */
@Injectable({
  providedIn: 'root',
})
export class MockUserDirectory {
  private readonly mock = inject(MockApi);
  private readonly mockData = inject(MockDataService);

  public tables(accounts: AuthMockData['accounts']): Observable<DirectoryTables> {
    return combineLatest([
      this.mock.table<StaffRow>(STAFF_TABLE_PATH).pipe(catchError(() => of([] as StaffRow[]))),
      this.mock.table<PartnerRow>(PARTNERS_TABLE_PATH).pipe(catchError(() => of([] as PartnerRow[]))),
      this.mockData.load<{ id: string; name: string }[] | null>('tailors/tailors.json', null),
      this.mock.table<UserProfile>(USERS_TABLE_PATH).pipe(catchError(() => of([] as UserProfile[]))),
    ]).pipe(
      take(1),
      map(([staff, partners, tailors, users]) => ({
        accounts: mergeAccounts(accounts, users),
        staff,
        partners,
        tailorNames: Object.fromEntries((Array.isArray(tailors) ? tailors : []).map((t) => [t.id, t.name])),
      }))
    );
  }
}

/** The account behind a mobile number with the roles the server grants it now; null when it cannot log in. */
export function resolveAccount(tables: DirectoryTables, countryCode: string, mobileNumber: string): UserProfile | null {
  const base = tables.accounts.find((a) => a.mobileNumber === mobileNumber && a.user.countryCode === countryCode)?.user ?? null;
  const staff = tables.staff.find((s) => s.phoneNumber === `${countryCode}${mobileNumber}` && s.isActive) ?? null;
  // MEASUREMENT_STAFF comes only from an active staff record.
  const roles = new Set<UserRole>((base?.roles ?? []).filter((r) => r !== 'staff'));
  if (roles.has('partner') && !(base && tables.partners.some((p) => p.adminUserId === base.id && p.isActive))) roles.delete('partner');
  if (staff) roles.add('staff');
  if (!base && !staff) return null;
  // A new account (sign-up with a new number) exists before it registers a role.
  if (!roles.size && !base?.selfRegistered) return null;
  const employment: StaffEmployment | null = staff
    ? {
        employerType: staff.employerType,
        employerId: staff.employerId,
        employerName:
          staff.employerType === 'partner'
            ? (tables.partners.find((p) => p.id === staff.employerId)?.name ?? 'Measurement company')
            : (tables.tailorNames[staff.employerId] ?? 'Your tailor'),
        staffId: staff.id,
      }
    : null;
  const user: UserProfile = base ?? {
    id: staff!.userId,
    mobileNumber,
    countryCode,
    name: staff!.name,
    email: staff!.email ?? '',
    photoUrl: null,
    isProfileComplete: true,
    createdAt: staff!.createdAt,
  };
  return { ...user, roles: [...roles], employment };
}

/** The test accounts with this device's user records laid over them (new sign-ups appended). */
export function mergeAccounts(seed: AuthMockData['accounts'], users: readonly UserProfile[]): AuthMockData['accounts'] {
  const byId = new Map(users.map((u) => [u.id, u]));
  const merged = seed.map((a) => (byId.has(a.user.id) ? { mobileNumber: a.mobileNumber, user: byId.get(a.user.id)! } : a));
  const seedIds = new Set(seed.map((a) => a.user.id));
  return [...merged, ...users.filter((u) => !seedIds.has(u.id)).map((u) => ({ mobileNumber: u.mobileNumber, user: u }))];
}

/** True when the number is known but every role was withdrawn (e.g. a deactivated staff member). */
export function isWithdrawn(tables: DirectoryTables, countryCode: string, mobileNumber: string): boolean {
  return !resolveAccount(tables, countryCode, mobileNumber) && tables.staff.some((s) => s.phoneNumber === `${countryCode}${mobileNumber}`);
}

/** The user id a new staff member gets: the existing account of that number, or a new one. */
export function userIdForMobile(tables: Pick<DirectoryTables, 'accounts' | 'staff'>, countryCode: string, mobileNumber: string): string {
  return (
    tables.accounts.find((a) => a.mobileNumber === mobileNumber && a.user.countryCode === countryCode)?.user.id ??
    tables.staff.find((s) => s.phoneNumber === `${countryCode}${mobileNumber}`)?.userId ??
    `usr_staff_${mobileNumber}`
  );
}

/**
 * Adds a role to the account of a number (server side of a role registration): the user record to
 * write to auth/users.json and the account as it resolves afterwards. Null when the number has no account.
 */
export function grantRole(tables: DirectoryTables, countryCode: string, mobileNumber: string, role: UserRole): { record: UserProfile; user: UserProfile } | null {
  const current = resolveAccount(tables, countryCode, mobileNumber);
  if (!current) return null;
  const { employment: _employment, ...plain } = current;
  const base = tables.accounts.find((a) => a.user.id === current.id)?.user ?? { ...plain, roles: [] };
  const roles = [...new Set<UserRole>([...(base.roles ?? []), role])].filter((r) => r !== 'staff');
  const record: UserProfile = { ...base, roles, selfRegistered: true };
  return { record, user: { ...current, roles: [...new Set<UserRole>([...(current.roles ?? []), role])], selfRegistered: true } };
}
