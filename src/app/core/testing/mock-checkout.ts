/** Address, payment and checkout fixtures for specs (test-only). */
import { Address } from '../models/location.models';
import { PaymentSettings } from '../models/order.models';

/** A complete saved address in Agra (MG Road) with map coordinates. */
export function makeAddress(overrides: Partial<Address> = {}): Address {
  return {
    id: 'addr_home',
    userId: 'usr_1',
    label: 'home',
    recipientName: 'Test Customer',
    phoneNumber: '+919999999999',
    line1: 'Flat 302, Shanti Apartments',
    line2: 'MG Road, Pratap Pura',
    landmark: 'Collectorate',
    city: 'Agra',
    state: 'Uttar Pradesh',
    postalCode: '282001',
    countryCode: 'IN',
    coordinates: { latitude: 27.187, longitude: 78.012 },
    coordinatesAccuracyM: null,
    source: 'manual',
    isDefault: true,
    createdAt: '2026-10-17T08:00:00Z',
    updatedAt: '2026-10-17T08:00:00Z',
    ...overrides,
  };
}

/** Online + Cash on Delivery, no gateway (as in settings/payment-methods.json). */
export function makePaymentSettings(overrides: Partial<PaymentSettings> = {}): PaymentSettings {
  return {
    methods: [
      { id: 'online', label: 'Online Payment', description: 'UPI, cards or net banking', isEnabled: true },
      { id: 'cod', label: 'Cash on Delivery', description: 'Pay in cash when your order is delivered', isEnabled: true },
    ],
    gateway: { provider: null },
    ...overrides,
  };
}
