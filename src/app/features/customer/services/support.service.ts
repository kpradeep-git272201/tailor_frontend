import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, Observable, combineLatest, defer, map, take } from 'rxjs';
import { HelpCenterContent, LegalDocument, SupportTicket, SupportTicketInput } from '../models/account.models';
import { newUuid } from '../../../shared/utils/id.utils';
import { isArray, readStore, writeStore } from '../../../shared/utils/local-store.utils';
import { AuthService } from '../../../core/auth/auth.service';
import { MockDataService } from '../../../core/mock/mock-data.service';
import { OrderService } from '../../orders/services/order.service';

/** The complaint was refused; `errors` maps fields to messages. */
export class SupportValidationError extends Error {
  constructor(public readonly errors: Partial<Record<'orderId' | 'categoryId' | 'description' | 'session', string>>) {
    super(Object.values(errors)[0] ?? 'The request could not be submitted.');
    this.name = 'SupportValidationError';
  }
}

export const COMPLAINT_MIN_LENGTH = 20;
export const COMPLAINT_MAX_LENGTH = 1000;

/**
 * SupportService — Help & Support and Privacy & Legal content.
 *
 * - FAQs, contact details and complaint categories: support/help-center.json.
 * - Privacy Policy and Terms: legal/legal-documents.json.
 * - Order complaints are validated against the user's orders and kept on this
 *   device as support requests until the support API exists
 *   (future POST/GET /api/v1/support/tickets).
 */
@Injectable({
  providedIn: 'root',
})
export class SupportService {
  public static readonly STORAGE_KEY = 'tailor_app_support_tickets';

  private readonly auth = inject(AuthService);
  private readonly mockData = inject(MockDataService);
  private readonly orders = inject(OrderService);
  private readonly helpPath = 'support/help-center.json';
  private readonly legalPath = 'legal/legal-documents.json';
  private readonly store$ = new BehaviorSubject<SupportTicket[]>(
    readStore<unknown[]>(SupportService.STORAGE_KEY, [], isArray).filter(
      (t): t is SupportTicket => !!t && typeof (t as SupportTicket).id === 'string' && typeof (t as SupportTicket).ticketNumber === 'string'
    )
  );

  /** null if the help content could not be loaded. */
  public getHelpCenter(): Observable<HelpCenterContent | null> {
    return this.mockData
      .load<HelpCenterContent | null>(this.helpPath, null)
      .pipe(map((c) => (c && c.contact && Array.isArray(c.faqs) && Array.isArray(c.complaintCategories) ? c : null)));
  }

  /** undefined → not found; null → could not be loaded. */
  public getLegalDocument(id: string): Observable<LegalDocument | null | undefined> {
    return this.mockData
      .load<LegalDocument[] | null>(this.legalPath, null)
      .pipe(map((docs) => (Array.isArray(docs) ? docs.find((d) => d.id === id) : null)));
  }

  /** The signed-in user's requests, newest first. */
  public getTickets(): Observable<SupportTicket[]> {
    return defer(() => {
      const userId = this.auth.currentUser()?.id ?? null;
      return this.store$.pipe(
        map((all) => all.filter((t) => t.userId === userId).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)))
      );
    });
  }

  /** Raises a complaint about one of the user's orders. Errors with SupportValidationError. */
  public createTicket(input: SupportTicketInput): Observable<SupportTicket> {
    return combineLatest([this.getHelpCenter(), this.orders.getMyOrders()]).pipe(
      take(1),
      map(([help, mine]) => {
        const userId = this.auth.currentUser()?.id;
        const errors: SupportValidationError['errors'] = {};
        if (!userId) errors.session = 'Please sign in to raise a complaint.';
        const order = mine.orders.find((o) => o.id === input.orderId);
        if (!order) errors.orderId = 'Choose the order this is about';
        const category = help?.complaintCategories.find((c) => c.id === input.categoryId);
        if (!category) errors.categoryId = 'Choose what went wrong';
        const description = input.description.trim();
        if (description.length < COMPLAINT_MIN_LENGTH) errors.description = `Describe the problem in at least ${COMPLAINT_MIN_LENGTH} characters`;
        else if (description.length > COMPLAINT_MAX_LENGTH) errors.description = `Use up to ${COMPLAINT_MAX_LENGTH} characters`;
        if (Object.keys(errors).length) throw new SupportValidationError(errors);
        const uuid = newUuid();
        const ticket: SupportTicket = {
          id: `tkt_${uuid}`,
          ticketNumber: 'SR-' + uuid.replace(/-/g, '').slice(0, 8).toUpperCase(),
          userId: userId!,
          orderId: order!.id,
          orderNumber: order!.orderNumber,
          categoryId: category!.id,
          categoryLabel: category!.label,
          description,
          status: 'submitted',
          createdAt: new Date().toISOString(),
        };
        this.commit([...this.store$.value, ticket]);
        return ticket;
      })
    );
  }

  /** Removes every request of `userId` (account deletion). */
  public clearForUser(userId: string): void {
    this.commit(this.store$.value.filter((t) => t.userId !== userId));
  }

  private commit(list: SupportTicket[]): void {
    this.store$.next(list);
    writeStore(SupportService.STORAGE_KEY, list);
  }
}
