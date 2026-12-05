import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { firstValueFrom, of } from 'rxjs';
import { SupportService, SupportValidationError } from './support.service';
import { AuthService } from '../../../core/auth/auth.service';
import { MockDataService } from '../../../core/mock/mock-data.service';
import { OrderService } from '../../orders/services/order.service';
import { makeOrder } from '../../../testing/mock-checkout';

const help = {
  contact: { phone: null, email: null, whatsapp: null, hours: '10–7' },
  faqs: [{ id: 'f1', category: 'Orders', question: 'Q', answer: 'A' }],
  complaintCategories: [{ id: 'delay', label: 'Order is delayed' }],
};
const legal = [{ id: 'privacy', title: 'Privacy Policy', version: '1', lastUpdated: '2026-12-05', sections: [] }];

describe('SupportService', () => {
  let service: SupportService;
  let user: ReturnType<typeof signal<{ id: string } | null>>;
  let files: Record<string, unknown>;
  const order = makeOrder();
  const input = { orderId: order.id, categoryId: 'delay', description: '  My order has not arrived on the promised date.  ' };

  function create() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { currentUser: user } },
        { provide: MockDataService, useValue: { load: vi.fn((p: string, empty: unknown) => of(files[p] ?? empty)) } },
        { provide: OrderService, useValue: { getMyOrders: () => of({ orders: [order], serverError: false }) } },
      ],
    });
    service = TestBed.inject(SupportService);
  }

  beforeEach(() => {
    localStorage.clear();
    user = signal({ id: 'usr_1' });
    files = { 'support/help-center.json': help, 'legal/legal-documents.json': legal };
    create();
  });
  afterEach(() => localStorage.clear());

  it('should load the help content, or null when it fails', async () => {
    expect((await firstValueFrom(service.getHelpCenter()))?.faqs).toHaveLength(1);
    files = {};
    expect(await firstValueFrom(service.getHelpCenter())).toBeNull();
  });

  it('should find a legal document, undefined when unknown and null on failure', async () => {
    expect((await firstValueFrom(service.getLegalDocument('privacy')))?.title).toBe('Privacy Policy');
    expect(await firstValueFrom(service.getLegalDocument('cookies'))).toBeUndefined();
    files = {};
    expect(await firstValueFrom(service.getLegalDocument('privacy'))).toBeNull();
  });

  it('should raise a complaint about one of the user’s orders', async () => {
    const ticket = await firstValueFrom(service.createTicket(input));
    expect(ticket).toMatchObject({
      userId: 'usr_1',
      orderNumber: order.orderNumber,
      categoryLabel: 'Order is delayed',
      description: 'My order has not arrived on the promised date.',
      status: 'submitted',
    });
    expect(ticket.ticketNumber).toMatch(/^SR-[0-9A-F]{8}$/);
    create();
    expect((await firstValueFrom(service.getTickets())).map((t) => t.id)).toEqual([ticket.id]);
  });

  it('should refuse an unknown order or category and a short description', async () => {
    const error = await firstValueFrom(service.createTicket({ orderId: 'ord_x', categoryId: 'x', description: 'Too short' })).catch((e) => e);
    expect(error).toBeInstanceOf(SupportValidationError);
    expect(error.errors).toEqual({
      orderId: 'Choose the order this is about',
      categoryId: 'Choose what went wrong',
      description: 'Describe the problem in at least 20 characters',
    });
  });

  it('should keep tickets per user and clear them', async () => {
    await firstValueFrom(service.createTicket(input));
    user.set({ id: 'usr_2' });
    expect(await firstValueFrom(service.getTickets())).toEqual([]);
    user.set({ id: 'usr_1' });
    service.clearForUser('usr_1');
    expect(await firstValueFrom(service.getTickets())).toEqual([]);
  });
});
