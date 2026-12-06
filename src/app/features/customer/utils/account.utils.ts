import { MeasurementField, MeasurementInput, MeasurementTemplate, MeasurementUnit, ProfileUpdate } from '../models/account.models';

/* ------------------------------------------------------------------ Profile */

/** Letters (any script), spaces, dots, apostrophes and hyphens; 2–60 characters. */
export const PROFILE_NAME_PATTERN = /^[\p{L}][\p{L} .'-]{1,59}$/u;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** Largest photo file accepted before resizing. */
export const PROFILE_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const PROFILE_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export type ProfileField = 'name' | 'email';

/** Problems with a profile edit, by field; empty when it can be saved. */
export function profileErrors(input: Pick<ProfileUpdate, 'name' | 'email'>): Partial<Record<ProfileField, string>> {
  const errors: Partial<Record<ProfileField, string>> = {};
  const name = input.name.trim().replace(/\s+/g, ' ');
  if (!name) errors.name = 'Enter your name';
  else if (!PROFILE_NAME_PATTERN.test(name)) errors.name = 'Use 2–60 letters (spaces, . \' - allowed)';
  const email = input.email.trim();
  if (!email) errors.email = 'Enter your email address';
  else if (!EMAIL_PATTERN.test(email) || email.length > 254) errors.email = 'Enter a valid email address';
  return errors;
}

/** Why a chosen photo file cannot be used; null when it can. */
export function photoFileError(file: Pick<File, 'type' | 'size'>): string | null {
  if (!PROFILE_PHOTO_TYPES.includes(file.type)) return 'Choose a JPG, PNG or WebP image.';
  if (file.size > PROFILE_PHOTO_MAX_BYTES) return 'Choose an image smaller than 5 MB.';
  return null;
}

/** Up to two initials for an avatar, e.g. "Test Customer" → "TC". */
export function initials(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return parts.length ? (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() : '';
}

/* ------------------------------------------------------------- Measurements */

const CM_PER_INCH = 2.54;

export const MEASUREMENT_UNIT_LABEL: Record<MeasurementUnit, string> = { in: 'in', cm: 'cm' };

/** One decimal place. */
const round1 = (v: number) => Math.round(v * 10) / 10;

/** A value in `from` units expressed in `to` units (one decimal). */
export function convertMeasurement(value: number, from: MeasurementUnit, to: MeasurementUnit): number {
  if (from === to) return value;
  return round1(from === 'in' ? value * CM_PER_INCH : value / CM_PER_INCH);
}

/** The allowed range of a field in `unit`. */
export function fieldRange(field: MeasurementField, unit: MeasurementUnit): { min: number; max: number } {
  return { min: convertMeasurement(field.minIn, 'in', unit), max: convertMeasurement(field.maxIn, 'in', unit) };
}

/** Problems with a measurement set: `name` and field ids → message; empty when it can be saved. */
export function measurementErrors(template: MeasurementTemplate, input: MeasurementInput): Record<string, string> {
  const errors: Record<string, string> = {};
  const name = input.name.trim();
  if (!name) errors['name'] = 'Give this set a name, e.g. "Me" or "Regular fit"';
  else if (name.length > 40) errors['name'] = 'Use up to 40 characters';
  for (const field of template.fields.filter((f) => f.type !== 'choice')) {
    const value = input.values[field.id];
    if (value === null || value === undefined || Number.isNaN(value)) {
      if (field.required) errors[field.id] = `Enter the ${field.label.toLowerCase()}`;
      continue;
    }
    const { min, max } = fieldRange(field, input.unit);
    if (value < min || value > max) errors[field.id] = `Enter a value between ${min} and ${max} ${MEASUREMENT_UNIT_LABEL[input.unit]}`;
  }
  if (input.notes.length > 300) errors['notes'] = 'Use up to 300 characters';
  return errors;
}

/** The values to store: entered fields only, one decimal. */
export function cleanMeasurementValues(template: MeasurementTemplate, values: MeasurementInput['values']): Record<string, number> {
  const clean: Record<string, number> = {};
  for (const field of template.fields.filter((f) => f.type !== 'choice')) {
    const v = values[field.id];
    if (typeof v === 'number' && Number.isFinite(v)) clean[field.id] = round1(v);
  }
  return clean;
}

/** Short summary of a set, e.g. "Chest 40 · Waist 34 · Shoulder 18 in". */
export function measurementSummary(template: MeasurementTemplate | null, values: Record<string, number>, unit: MeasurementUnit, max = 3): string {
  if (!template) return '';
  const parts = template.fields.filter((f) => values[f.id] !== undefined).slice(0, max).map((f) => `${f.label} ${values[f.id]}`);
  return parts.length ? `${parts.join(' · ')} ${MEASUREMENT_UNIT_LABEL[unit]}` : '';
}
