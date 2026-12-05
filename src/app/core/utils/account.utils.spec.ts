import { describe, it, expect } from 'vitest';
import { MeasurementTemplate } from '../models/account.models';
import {
  cleanMeasurementValues,
  convertMeasurement,
  fieldRange,
  initials,
  measurementErrors,
  measurementSummary,
  photoFileError,
  profileErrors,
} from './account.utils';

const shirt: MeasurementTemplate = {
  articleId: 'art_shirt',
  articleName: 'Shirt',
  fields: [
    { id: 'chest', label: 'Chest', hint: '', required: true, minIn: 26, maxIn: 60 },
    { id: 'waist', label: 'Waist', hint: '', required: true, minIn: 22, maxIn: 60 },
    { id: 'bicep', label: 'Bicep', hint: '', required: false, minIn: 8, maxIn: 24 },
  ],
};

describe('account.utils', () => {
  describe('profileErrors', () => {
    it('should accept a valid name and email', () => {
      expect(profileErrors({ name: '  Asha  Rao ', email: 'asha@example.com' })).toEqual({});
      expect(profileErrors({ name: "D'Souza-Pai", email: 'a.b@mail.co.in' })).toEqual({});
    });
    it('should require both fields', () => {
      expect(profileErrors({ name: ' ', email: '' })).toEqual({ name: 'Enter your name', email: 'Enter your email address' });
    });
    it('should reject names with digits or a single letter, and malformed emails', () => {
      expect(profileErrors({ name: 'A', email: 'x@y.com' }).name).toContain('2–60 letters');
      expect(profileErrors({ name: 'Asha 2', email: 'x@y.com' }).name).toContain('2–60 letters');
      expect(profileErrors({ name: 'Asha', email: 'asha@example' }).email).toBe('Enter a valid email address');
      expect(profileErrors({ name: 'Asha', email: 'a sha@example.com' }).email).toBe('Enter a valid email address');
    });
  });

  it('photoFileError should accept JPG/PNG/WebP up to 5 MB', () => {
    expect(photoFileError({ type: 'image/png', size: 1000 })).toBeNull();
    expect(photoFileError({ type: 'image/gif', size: 1000 })).toContain('JPG, PNG or WebP');
    expect(photoFileError({ type: 'image/jpeg', size: 6 * 1024 * 1024 })).toContain('5 MB');
  });

  it('initials should take the first and last name', () => {
    expect(initials('Test Customer')).toBe('TC');
    expect(initials('asha')).toBe('A');
    expect(initials('Asha Kumari Rao')).toBe('AR');
    expect(initials(null)).toBe('');
  });

  it('convertMeasurement and fieldRange should convert inches and centimetres', () => {
    expect(convertMeasurement(40, 'in', 'cm')).toBe(101.6);
    expect(convertMeasurement(101.6, 'cm', 'in')).toBe(40);
    expect(convertMeasurement(40, 'in', 'in')).toBe(40);
    expect(fieldRange(shirt.fields[0], 'cm')).toEqual({ min: 66, max: 152.4 });
  });

  describe('measurementErrors', () => {
    const input = { articleId: 'art_shirt', name: 'Me', unit: 'in' as const, values: { chest: 40, waist: 34 }, notes: '' };
    it('should accept required fields within range, optional ones left out', () => {
      expect(measurementErrors(shirt, input)).toEqual({});
    });
    it('should report a missing name, missing required fields and out-of-range values', () => {
      const errors = measurementErrors(shirt, { ...input, name: ' ', values: { chest: 70, bicep: 2 } });
      expect(errors['name']).toContain('Give this set a name');
      expect(errors['chest']).toBe('Enter a value between 26 and 60 in');
      expect(errors['waist']).toBe('Enter the waist');
      expect(errors['bicep']).toBe('Enter a value between 8 and 24 in');
    });
    it('should check the range in the chosen unit', () => {
      expect(measurementErrors(shirt, { ...input, unit: 'cm', values: { chest: 101.6, waist: 86.4 } })).toEqual({});
      expect(measurementErrors(shirt, { ...input, unit: 'cm', values: { chest: 40, waist: 86.4 } })['chest']).toBe(
        'Enter a value between 66 and 152.4 cm'
      );
    });
    it('should limit the notes to 300 characters', () => {
      expect(measurementErrors(shirt, { ...input, notes: 'x'.repeat(301) })['notes']).toBe('Use up to 300 characters');
    });
  });

  it('cleanMeasurementValues should keep entered template fields only, one decimal', () => {
    expect(cleanMeasurementValues(shirt, { chest: 40.04, waist: null, other: 3 } as never)).toEqual({ chest: 40 });
  });

  it('measurementSummary should list the first fields with the unit', () => {
    expect(measurementSummary(shirt, { chest: 40, waist: 34, bicep: 12 }, 'in', 2)).toBe('Chest 40 · Waist 34 in');
    expect(measurementSummary(shirt, {}, 'in')).toBe('');
    expect(measurementSummary(null, { chest: 40 }, 'in')).toBe('');
  });
});
