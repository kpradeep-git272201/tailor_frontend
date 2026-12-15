import { describe, it, expect } from 'vitest';
import { makeAddress } from '../../../testing/mock-checkout';
import statesMaster from '../../../../assets/mock-data/settings/india-states.json';
import {
  describeMissingFields,
  emptyAddressInput,
  formatAddressInline,
  formatAddressLines,
  fromNominatim,
  isAddressComplete,
  missingAddressFields,
  normalizeAddressInput,
  stateForPinCode,
  toE164Phone,
  toLocalPhone,
} from './address.utils';

describe('address utils', () => {
  it('should format an address as lines and inline', () => {
    const a = makeAddress();
    expect(formatAddressLines(a)).toEqual([
      'Flat 302, Shanti Apartments',
      'MG Road, Pratap Pura, Near Collectorate',
      'Agra, Uttar Pradesh 282001',
    ]);
    expect(formatAddressLines(makeAddress({ landmark: ' ', line1: '' }))).toEqual(['MG Road, Pratap Pura', 'Agra, Uttar Pradesh 282001']);
    expect(formatAddressInline(a)).toBe('Flat 302, Shanti Apartments, MG Road, Pratap Pura, Near Collectorate, Agra, Uttar Pradesh 282001');
  });

  it('should list missing or invalid fields', () => {
    expect(isAddressComplete(makeAddress())).toBe(true);
    const bad = makeAddress({ recipientName: ' ', phoneNumber: '+9112345', line1: '', postalCode: '028200' });
    expect(missingAddressFields(bad)).toEqual(['recipientName', 'phoneNumber', 'line1', 'postalCode']);
    expect(describeMissingFields(missingAddressFields(bad))).toBe('name, phone number, house / flat, PIN code');
  });

  it('should convert phone numbers between the form and E.164', () => {
    expect(toE164Phone('99999 99999')).toBe('+919999999999');
    expect(toE164Phone('+91 98765-43210')).toBe('+919876543210');
    expect(toE164Phone('09876543210')).toBe('+919876543210');
    expect(toE164Phone('12345')).toBe('12345');
    expect(toLocalPhone('+919999999999')).toBe('9999999999');
    expect(toLocalPhone('+14155550100')).toBe('+14155550100');
  });

  it('should trim input and drop invalid coordinates', () => {
    const input = emptyAddressInput('in', { line1: '  12 A  ', coordinates: { latitude: 95, longitude: 1 }, coordinatesAccuracyM: 12.6 });
    expect(normalizeAddressInput(input)).toMatchObject({ line1: '12 A', countryCode: 'IN', coordinates: null, coordinatesAccuracyM: null });
    const located = normalizeAddressInput({ ...input, coordinates: { latitude: 27.1, longitude: 78 } });
    expect(located).toMatchObject({ coordinates: { latitude: 27.1, longitude: 78 }, coordinatesAccuracyM: 13 });
  });

  it('should read a Nominatim reverse result', () => {
    expect(
      fromNominatim({
        display_name: '12, MG Road, Pratap Pura, Agra, Uttar Pradesh, 282001, India',
        address: {
          house_number: '12', road: 'MG Road', suburb: 'Pratap Pura', city: 'Agra', state: 'Uttar Pradesh', postcode: '282 001', country_code: 'in',
        },
      })
    ).toEqual({
      line1: '12',
      line2: 'MG Road, Pratap Pura',
      city: 'Agra',
      state: 'Uttar Pradesh',
      postalCode: '282001',
      countryCode: 'IN',
      displayName: '12, MG Road, Pratap Pura, Agra, Uttar Pradesh, 282001, India',
    });
    // Towns and villages are cities too.
    expect(fromNominatim({ address: { village: 'Shamsabad', postcode: '283125' } })?.city).toBe('Shamsabad');
    expect(fromNominatim({ error: 'Unable to geocode' })).toBeNull();
    expect(fromNominatim({ address: { country_code: 'in' } })).toBeNull();
    expect(fromNominatim(null)).toBeNull();
  });
});

describe('stateForPinCode', () => {
  const master = statesMaster as { states: string[]; pinPrefixes: Record<string, string> };

  it('should find the state of a complete PIN code from the master data (longest prefix wins)', () => {
    const cases: Record<string, string> = {
      '201005': 'Uttar Pradesh', // Ghaziabad
      '110001': 'Delhi',
      '122002': 'Haryana',
      '160017': 'Chandigarh',
      '160062': 'Punjab', // Mohali
      '248001': 'Uttarakhand', // Dehradun
      '282005': 'Uttar Pradesh',
      '403001': 'Goa',
      '400001': 'Maharashtra',
      '500001': 'Telangana',
      '560001': 'Karnataka',
      '600001': 'Tamil Nadu',
      '605001': 'Puducherry',
      '682001': 'Kerala',
      '700001': 'West Bengal',
      '737101': 'Sikkim',
      '781001': 'Assam',
      '834001': 'Jharkhand',
      '800001': 'Bihar',
    };
    for (const [pin, state] of Object.entries(cases)) expect(stateForPinCode(pin, master.pinPrefixes), pin).toBe(state);
  });

  it('should return null for incomplete, invalid or unknown PIN codes', () => {
    for (const pin of ['', '20100', '2010055', '012345', 'abcdef', '999999']) expect(stateForPinCode(pin, master.pinPrefixes), pin).toBeNull();
  });

  it('should only name states from the states list', () => {
    for (const s of Object.values(master.pinPrefixes)) expect(master.states).toContain(s);
  });
});
