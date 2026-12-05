/** Address, payment and checkout fixtures for specs (test-only). */
import { Address } from '../models/location.models';
import { Order, OrderStatus, OrderStatusSettings, PaymentSettings } from '../features/orders/models/order.models';
import orderStatusesJson from '../../assets/mock-data/settings/order-statuses.json';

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

/** The real settings/order-statuses.json (a fresh copy each call). */
export function makeOrderStatusSettings(): OrderStatusSettings {
  return JSON.parse(JSON.stringify(orderStatusesJson)) as OrderStatusSettings;
}

/**
 * A placed order: 2 × Shirt (Cotton Fabric, Mint) with Master Rajesh, Cash on Delivery,
 * placed 2026-12-05 10:00 UTC. `history` lists the statuses it went through (with times
 * one day apart); the last one is the current status.
 */
export function makeOrder(overrides: Partial<Order> = {}, history: OrderStatus[] = ['confirmed']): Order {
  const { isDefault, createdAt, updatedAt, ...address } = makeAddress();
  const at = (i: number) => new Date(Date.parse('2026-12-05T10:00:00.000Z') + i * 86_400_000).toISOString();
  const statusHistory = history.map((status, i) => ({ status, at: at(i) }));
  return {
    id: 'ord_7f3k9q2m-1111-4222-8333-444455556666',
    orderNumber: 'TA-7F3K9Q2M',
    userId: 'usr_1',
    status: history[history.length - 1],
    statusHistory,
    createdAt: at(0),
    updatedAt: at(history.length - 1),
    items: [{
      cartItemId: 'c1', fabricId: 'f1', fabricName: 'Cotton Fabric', categoryName: 'Cotton', variantId: 'v1', colorName: 'Mint',
      articleId: 'art_shirt', articleName: 'Shirt', image: 'shirt.png', quantity: 2, fabricUnitPrice: 499, fabricTotal: 998,
      stitchingUnitPrice: 300, stitchingPriceSource: 'tailor', stitchingTotal: 600, itemTotal: 1598, tailorId: 't_rajesh',
      tentativeDeliveryDate: '2026-12-11',
    }],
    tailors: [{
      tailorId: 't_rajesh', name: 'Master Rajesh', imageUrl: 'r.jpg', specialty: 'Suits', rating: 4.9, contactLabel: '',
      distanceKm: 4.29, distanceLabel: '4.3 km away', deliveryArea: 'inside', cartItemIds: ['c1'], articleCount: 2,
      stitchingTotal: 600, deliveryDate: '2026-12-11',
    }],
    deliveryAddress: address,
    billing: { currency: 'INR', itemCount: 2, fabricTotal: 998, stitchingTotal: 600, deliveryCharge: 0, handlingCharge: 9, grandTotal: 1607 },
    estimatedDeliveryDate: '2026-12-11',
    deliveredAt: history.includes('delivered') ? at(history.indexOf('delivered')) : null,
    payment: { method: 'cod', methodLabel: 'Cash on Delivery', status: 'cod_due', amount: 1607, currency: 'INR', gatewayReference: null },
    idempotencyKey: 'ck_1',
    ...overrides,
  };
}
