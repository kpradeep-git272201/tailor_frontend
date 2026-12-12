import { ApiFieldError } from '../../../core/api/api.models';
import { MeasurementAssignmentDto, MeasurementStaffDto, PartnerRequestDto, StaffAvailabilityDto, StaffInput } from '../models/measurement-workflow.models';
import { NOTE_MAX } from './measurement-workflow.utils';

/**
 * Staff management and partner request rules — pure functions shared by the staff
 * screens (tailor and partner company) and the mock server.
 */

export const STAFF_NAME_MAX = 60;
export const DECLINE_REASON_MIN = 5;

const MOBILE = /^[6-9]\d{9}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NAME = /^[\p{L}][\p{L} .'-]*$/u;

/** The staff input with whitespace trimmed and the mobile number as digits only. */
export function cleanStaffInput(input: StaffInput): StaffInput {
  return {
    name: (input.name ?? '').trim().replace(/\s+/g, ' '),
    mobileNumber: (input.mobileNumber ?? '').replace(/\D/g, ''),
    email: (input.email ?? '').trim() || null,
    isActive: input.isActive !== false,
  };
}

/**
 * Problems with a staff invitation / edit. A mobile number can belong to one measurement
 * staff record only (one employer per staff account).
 */
export function staffInputErrors(input: StaffInput, allStaff: readonly MeasurementStaffDto[], editingId: string | null, countryCode = '+91'): ApiFieldError[] {
  const v = cleanStaffInput(input);
  const errors: ApiFieldError[] = [];
  if (v.name.length < 2) errors.push({ field: 'name', message: 'Enter the staff member’s name' });
  else if (v.name.length > STAFF_NAME_MAX) errors.push({ field: 'name', message: `Use up to ${STAFF_NAME_MAX} characters` });
  else if (!NAME.test(v.name)) errors.push({ field: 'name', message: 'Use letters and spaces only' });
  if (!MOBILE.test(v.mobileNumber)) errors.push({ field: 'mobileNumber', message: 'Enter a valid 10-digit mobile number' });
  else if (allStaff.some((s) => s.id !== editingId && s.phoneNumber === `${countryCode}${v.mobileNumber}`)) {
    errors.push({ field: 'mobileNumber', message: 'This mobile number is already registered as measurement staff' });
  }
  if (v.email && !EMAIL.test(v.email)) errors.push({ field: 'email', message: 'Enter a valid email address' });
  return errors;
}

/** Open = not completed or cancelled: a staff member with open jobs cannot be deactivated. */
/** How busy a staff member is: open jobs and upcoming visits (soonest first, at most 5). */
export function staffAvailability(staffId: string, assignments: readonly MeasurementAssignmentDto[], now: Date): StaffAvailabilityDto {
  const mine = assignments.filter((a) => a.staffId === staffId && isOpenJob(a));
  const upcomingVisits = mine
    .flatMap((a) => a.visits.filter((v) => (v.status === 'scheduled' || v.status === 'confirmed') && Date.parse(v.scheduledAt) >= now.getTime()).map((v) => v.scheduledAt))
    .sort()
    .slice(0, 5);
  return { openJobs: mine.length, upcomingVisits };
}

/** A visit of the staff member within two hours of `at` (a likely double booking), or null. */
export function visitClash(availability: StaffAvailabilityDto | undefined, at: string | null): string | null {
  if (!availability || !at) return null;
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return null;
  return availability.upcomingVisits.find((v) => Math.abs(Date.parse(v) - t) < 2 * 3_600_000) ?? null;
}

export function isOpenJob(a: Pick<MeasurementAssignmentDto, 'status'>): boolean {
  return a.status !== 'completed' && a.status !== 'cancelled';
}

/** "+917777777777" → "7777777777" */
export function localMobile(phoneNumber: string): string {
  return phoneNumber.replace(/^\+91/, '');
}

export function noteErrors(note: string | null, field = 'note'): ApiFieldError[] {
  return (note ?? '').length > NOTE_MAX ? [{ field, message: `Use up to ${NOTE_MAX} characters` }] : [];
}

export function declineErrors(reason: string): ApiFieldError[] {
  const r = (reason ?? '').trim();
  if (r.length < DECLINE_REASON_MIN) return [{ field: 'reason', message: `Tell the tailor why (at least ${DECLINE_REASON_MIN} characters)` }];
  return noteErrors(r, 'reason');
}

export const PARTNER_REQUEST_STATUS_INFO: Record<PartnerRequestDto['status'], { label: string; tone: 'info' | 'warning' | 'success' | 'danger' | 'progress' }> = {
  requested: { label: 'Awaiting partner', tone: 'warning' },
  accepted: { label: 'Accepted', tone: 'progress' },
  declined: { label: 'Declined', tone: 'danger' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
  completed: { label: 'Completed', tone: 'success' },
};
