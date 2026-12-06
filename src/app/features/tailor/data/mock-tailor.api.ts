import { Injectable, inject } from '@angular/core';
import { Observable, combineLatest, map, take } from 'rxjs';
import { MockApi } from '../../../core/mock/mock-api.service';
import { MockDb } from '../../../core/mock/mock-db.service';
import { ApiResponse, Page, PageQuery } from '../../../core/api/api.models';
import { AuthSession } from '../../../core/auth/auth.models';
import { Article } from '../../products/models/article.models';
import { Order } from '../../orders/models/order.models';
import {
  EarningTransactionDto,
  EarningsSummaryDto,
  RejectTailorOrderRequest,
  ScheduleTrialRequest,
  TailorAccountDto,
  TailorAvailabilityDto,
  TailorLookupsDto,
  TailorNotificationDto,
  TailorOrderDto,
  TailorOrderQuery,
  TailorOrderStatus,
  TailorOrderStatusEvent,
  TailorPricingDto,
  TransactionQuery,
  UpdateAvailabilityRequest,
  UpdatePricingRequest,
  UpdateTailorOrderStatusRequest,
} from '../models/tailor-portal.models';
import { TailorCapacity } from '../../booking/models/stitching-schedule.models';
import { MockDataService } from '../../../core/mock/mock-data.service';
import { OrderService } from '../../orders/services/order.service';
import { toMinorUnits } from '../../../shared/utils/money.utils';
import { toLocalDateString } from '../../../shared/utils/date.utils';
import { MockMeasurementStore, MeasurementSnapshot } from '../../measurements/data/mock-measurement.store';
import {
  AssignStaffRequest,
  MeasurementAssignmentDto,
  MeasurementStaffDto,
  OrderWorkflowDto,
  ScheduleVisitRequest,
} from '../../measurements/models/measurement-workflow.models';
import { NOTE_MAX, visitErrors, withVisit } from '../../measurements/utils/measurement-workflow.utils';
import {
  CUSTOMER_STATUS_FOR,
  acceptanceIssue,
  TAILOR_STATUS_INFO,
  TRIAL_STATUSES,
  availabilityErrors,
  canReportProgress,
  customerStatusFromParts,
  priceErrors,
  rejectErrors,
  trialErrors,
} from '../utils/tailor-order.utils';
import type { TailorApi } from './tailor.api';

const ORDERS = 'tailor/orders.json';
const TRANSACTIONS = 'tailor/earnings/transactions.json';
const NOTIFICATIONS = 'tailor/notifications.json';
const CAPACITY = 'tailors/tailor-capacity.json';
const PRICING = 'tailors/tailor-pricing.json';
const SESSION_KEY = 'tailor_app_session';
const DEFAULT_HOURS = { start: '10:00', end: '19:00' };

interface Ctx {
  account: TailorAccountDto;
  now: Date;
}

/**
 * TailorApi simulated on this device — the "server" of the tailor portal.
 *
 * Seed data: src/assets/mock-api/tailor/* (response envelopes) and the existing
 * tailor tables (tailors/tailor-capacity.json, tailors/tailor-pricing.json).
 * Writes go to MockDb, so the customer side sees them (a tailor going offline,
 * a changed price). Orders customers placed on this device are offered to their
 * tailor as new requests; the tailor's progress moves the customer's order
 * forward (OrderService.recordFulfilmentStatus), as the backend will.
 *
 * Rules enforced like the server: tailor role required (401/403), only the
 * tailor's own orders (404), valid status changes (409), request validation (422).
 */
@Injectable({
  providedIn: 'root',
})
export class MockTailorApi implements TailorApi {
  private readonly mock = inject(MockApi);
  private readonly db = inject(MockDb);
  private readonly mockData = inject(MockDataService);
  private readonly orderService = inject(OrderService);
  private readonly store = inject(MockMeasurementStore);

  /* -------------------------------------------------------------- Account */

  public getAccount(): Observable<TailorAccountDto> {
    return this.mock.sendData(() => this.guard((ctx) => this.mock.ok(ctx.account)));
  }

  public getLookups(): Observable<TailorLookupsDto> {
    return this.mock.sendData(() => this.guard(() => this.mock.with(this.lookups(), (l) => this.mock.ok(l))));
  }

  public getAvailability(): Observable<TailorAvailabilityDto> {
    return this.mock.sendData(() => this.guard((ctx) => this.mock.with(this.availability(ctx), (a) => this.mock.ok(a))));
  }

  public updateAvailability(request: UpdateAvailabilityRequest): Observable<TailorAvailabilityDto> {
    return this.mock.sendData(() =>
      this.guard((ctx) =>
        this.mock.with(this.availability(ctx), (current) => {
          const errors = availabilityErrors(request);
          if (errors.length) return this.mock.invalid(errors);
          const next: TailorAvailabilityDto = {
            ...current,
            ...(request.isAcceptingOrders !== undefined ? { isAcceptingOrders: request.isAcceptingOrders } : {}),
            ...(request.workingDays !== undefined ? { workingDays: [...request.workingDays] } : {}),
            ...(request.dailyCapacityHours !== undefined ? { dailyCapacityHours: request.dailyCapacityHours } : {}),
            ...(request.workingHours !== undefined ? { workingHours: { ...request.workingHours } } : {}),
            updatedAt: ctx.now.toISOString(),
          };
          this.db.upsert(CAPACITY, next);
          return this.mock.ok(next, 'Availability saved.');
        })
      )
    );
  }

  public getPricing(): Observable<TailorPricingDto[]> {
    return this.mock.sendData(() =>
      this.guard((ctx) =>
        this.mock.with(this.mockData.load<TailorPricingDto[] | null>(PRICING, null), (all) =>
          all ? this.mock.ok(all.filter((p) => p.tailorId === ctx.account.tailorId)) : this.mock.error(500)
        )
      )
    );
  }

  public updatePricing(articleId: string, request: UpdatePricingRequest): Observable<TailorPricingDto> {
    return this.mock.sendData(() =>
      this.guard((ctx) =>
        this.mock.with(
          combineLatest([this.mockData.load<TailorPricingDto[] | null>(PRICING, null), this.mockData.load<Article[]>('articles/articles.json', [])]),
          ([all, articles]) => {
            if (!all) return this.mock.error(500);
            if (!articles.some((a) => a.id === articleId)) return this.mock.error(404, 'This article was not found.');
            const errors = priceErrors(request.stitchingPriceMinor);
            if (typeof request.isActive !== 'boolean') errors.push({ field: 'isActive', message: 'Choose whether you stitch this article' });
            if (errors.length) return this.mock.invalid(errors);
            const now = ctx.now.toISOString();
            const existing = all.find((p) => p.tailorId === ctx.account.tailorId && p.articleId === articleId);
            const saved: TailorPricingDto = existing
              ? { ...existing, stitchingPriceMinor: request.stitchingPriceMinor, isActive: request.isActive, updatedAt: now }
              : {
                  id: `tp_${ctx.account.tailorId.replace(/^tailor_/, '')}_${articleId.replace(/^art_/, '')}`,
                  tailorId: ctx.account.tailorId,
                  articleId,
                  stitchingPriceMinor: request.stitchingPriceMinor,
                  currency: 'INR',
                  isActive: request.isActive,
                  createdAt: now,
                  updatedAt: now,
                };
            this.db.upsert(PRICING, saved);
            return this.mock.ok(saved, 'Price saved.');
          }
        )
      )
    );
  }

  /* --------------------------------------------------------------- Orders */

  public listOrders(query: TailorOrderQuery): Observable<Page<TailorOrderDto>> {
    return this.mock.sendPage(() =>
      this.guard((ctx) =>
        this.mock.with(this.orders(ctx), (orders) => {
          const statuses = query.status?.length ? new Set(query.status) : null;
          const list = orders.filter((o) => !statuses || statuses.has(o.status));
          const sort = query.sort ?? '-requested_at';
          list.sort((a, b) =>
            sort === 'due_date'
              ? a.dueDate.localeCompare(b.dueDate) || a.requestedAt.localeCompare(b.requestedAt)
              : sort === '-updated_at'
                ? b.updatedAt.localeCompare(a.updatedAt)
                : b.requestedAt.localeCompare(a.requestedAt)
          );
          return this.mock.page(list, query);
        })
      )
    );
  }

  public getOrder(id: string): Observable<TailorOrderDto> {
    return this.mock.sendData(() => this.withOrder(id, (order) => this.mock.ok(order)));
  }

  /** Accepting does not start stitching: measurements come next. Availability and capacity are re-checked. */
  public acceptOrder(id: string): Observable<TailorOrderDto> {
    return this.mock.sendData(() =>
      this.withOrder(id, (order, ctx) =>
        this.mock.with(combineLatest([this.availability(ctx), this.store.snapshot()]), ([availability, snap]) => {
          if (order.status !== 'requested') return this.notOpen(order);
          const issue = acceptanceIssue(order, availability, snap.schedule);
          if (issue) return this.mock.error(409, issue);
          const at = ctx.now.toISOString();
          const saved = this.save({ ...order, ...this.event(order, 'accepted', at, 'Accepted by the tailor'), acceptedAt: at });
          return this.mock.ok(this.store.decorate(saved, snap), 'Order accepted. Arrange the measurements next.');
        })
      )
    );
  }

  public rejectOrder(id: string, request: RejectTailorOrderRequest): Observable<TailorOrderDto> {
    return this.mock.sendData(() =>
      this.withOrder(id, (order, ctx) =>
        this.mock.with(this.lookups(), (lookups) => {
          if (order.status !== 'requested') return this.notOpen(order);
          const errors = rejectErrors(request, lookups);
          if (errors.length) return this.mock.invalid(errors);
          const at = ctx.now.toISOString();
          const note = request.note?.trim() || null;
          const saved = this.save({ ...order, ...this.event(order, 'rejected', at, note), rejection: { reasonCode: request.reasonCode, note, rejectedAt: at } });
          const label = lookups.rejectReasons.find((r) => r.code === request.reasonCode)?.label ?? request.reasonCode;
          this.notifyCustomerOfDecline(saved, note ? `${label}: ${note}` : label);
          return this.mock.ok(saved, 'Order declined. The customer has been notified.');
        })
      )
    );
  }

  public updateOrderStatus(id: string, request: UpdateTailorOrderStatusRequest): Observable<TailorOrderDto> {
    return this.mock.sendData(() =>
      this.withOrder(id, (order, ctx) => {
        if (!canReportProgress(order.status, request.status)) {
          return this.mock.error(409, `This order is "${TAILOR_STATUS_INFO[order.status].label}" and cannot be moved to "${TAILOR_STATUS_INFO[request.status].label}".`);
        }
        if ((request.note ?? '').length > 300) return this.mock.invalid([{ field: 'note', message: 'Use up to 300 characters' }]);
        if (request.status === 'in_progress' && !order.measurement.canStartStitching) {
          return this.mock.error(409, 'Stitching can start once the customer has approved the measurements of every item.');
        }
        const at = ctx.now.toISOString();
        const saved = this.save({
          ...order,
          ...this.event(order, request.status, at, request.note?.trim() || null),
          deliveredAt: request.status === 'delivered' ? at : order.deliveredAt,
        });
        if (request.status === 'delivered') this.recordEarning(saved, ctx);
        return this.mock.ok(saved, `Order updated: ${TAILOR_STATUS_INFO[request.status].label}.`);
      })
    );
  }

  public scheduleTrial(id: string, request: ScheduleTrialRequest): Observable<TailorOrderDto> {
    return this.mock.sendData(() =>
      this.withOrder(id, (order, ctx) =>
        this.mock.with(this.availability(ctx), (availability) => {
          if (!TRIAL_STATUSES.includes(order.status)) {
            return this.mock.error(409, 'A trial can be scheduled once stitching has started and before the order is ready.');
          }
          const errors = trialErrors(request, order, availability, ctx.now);
          if (errors.length) return this.mock.invalid(errors);
          const note = request.note?.trim() || null;
          const trial = { scheduledAt: new Date(request.scheduledAt).toISOString(), location: request.location, note };
          const at = ctx.now.toISOString();
          return this.mock.ok(this.save({ ...order, ...this.event(order, 'trial_scheduled', at, note), trial }), 'Trial scheduled.');
        })
      )
    );
  }

  /* --------------------------------------------------------- Measurements */

  public listStaff(): Observable<MeasurementStaffDto[]> {
    return this.mock.sendData(() =>
      this.guard((ctx) =>
        this.mock.with(this.store.snapshot(), (snap) =>
          this.mock.ok(snap.staff.filter((s) => s.tailorId === ctx.account.tailorId && s.isActive).sort((a, b) => a.name.localeCompare(b.name)))
        )
      )
    );
  }

  public getMeasurementWorkflow(id: string): Observable<OrderWorkflowDto> {
    return this.mock.sendData(() =>
      this.withOrder(id, (order) =>
        this.mock.with(combineLatest([this.store.snapshot(), this.lookups()]), ([snap, lookups]) => this.mock.ok(this.store.workflow(order, snap, lookups, true)))
      )
    );
  }

  /** Assigns (or reassigns) the staff member who takes the measurements, optionally with the first visit. */
  public assignMeasurementStaff(id: string, request: AssignStaffRequest): Observable<OrderWorkflowDto> {
    return this.mock.sendData(() =>
      this.withOrder(id, (order, ctx) =>
        this.mock.with(combineLatest([this.store.snapshot(), this.lookups()]), ([snap, lookups]) => {
          const blocked = this.measuringBlocked(order, snap, lookups);
          if (blocked) return blocked;
          const staff = snap.staff.find((s) => s.id === request.staffId && s.tailorId === ctx.account.tailorId && s.isActive);
          const errors = staff ? [] : [{ field: 'staffId', message: 'Choose a staff member' }];
          if (request.visitAt) errors.push(...visitErrors(request.visitAt, ctx.now, order.dueDate, request.note));
          else if ((request.note ?? '').length > NOTE_MAX) errors.push({ field: 'note', message: `Use up to ${NOTE_MAX} characters` });
          if (errors.length || !staff) return this.mock.invalid(errors);
          const at = ctx.now.toISOString();
          const current = this.store.assignmentOf(snap, order.id);
          let assignment: MeasurementAssignmentDto = current
            ? {
                ...current,
                staffId: staff.id,
                staffName: staff.name,
                staffPhone: staff.phoneNumber,
                assignedAt: current.staffId === staff.id ? current.assignedAt : at,
                updatedAt: at,
              }
            : {
                id: `masg_${order.id.replace(/^tord_/, '')}`,
                tailorOrderId: order.id,
                orderId: order.orderId,
                orderNumber: order.orderNumber,
                tailorId: order.tailorId,
                staffId: staff.id,
                staffName: staff.name,
                staffPhone: staff.phoneNumber,
                status: 'assigned',
                visits: [],
                assignedAt: at,
                createdAt: at,
                updatedAt: at,
              };
          if (request.visitAt) assignment = withVisit(assignment, snap.records, request.visitAt, request.note, 'tailor', at);
          this.store.saveAssignment(assignment);
          return this.workflowAfterWrite(order, lookups, `${staff.name} will take the measurements.`);
        })
      )
    );
  }

  /** Schedules (or reschedules) the visit of the assigned staff member. */
  public scheduleMeasurementVisit(id: string, request: ScheduleVisitRequest): Observable<OrderWorkflowDto> {
    return this.mock.sendData(() =>
      this.withOrder(id, (order, ctx) =>
        this.mock.with(combineLatest([this.store.snapshot(), this.lookups()]), ([snap, lookups]) => {
          const blocked = this.measuringBlocked(order, snap, lookups);
          if (blocked) return blocked;
          const assignment = this.store.assignmentOf(snap, order.id);
          if (!assignment) return this.mock.error(409, 'Assign a staff member before scheduling the visit.');
          const errors = visitErrors(request.scheduledAt, ctx.now, order.dueDate, request.note);
          if (errors.length) return this.mock.invalid(errors);
          this.store.saveAssignment(withVisit(assignment, snap.records, request.scheduledAt, request.note, 'tailor', ctx.now.toISOString()));
          return this.workflowAfterWrite(order, lookups, 'Measurement visit scheduled.');
        })
      )
    );
  }

  /* ------------------------------------------------------------- Earnings */

  public getEarningsSummary(): Observable<EarningsSummaryDto> {
    return this.mock.sendData(() =>
      this.guard((ctx) =>
        this.mock.with(combineLatest([this.transactions(ctx), this.orders(ctx)]), ([txns, orders]) => {
          const earnings = txns.filter((t) => t.type === 'order_earning' && t.status !== 'failed');
          const payouts = txns.filter((t) => t.type === 'payout' && t.status === 'paid').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          const today = toLocalDateString(ctx.now);
          const month = today.slice(0, 7);
          const sum = (list: EarningTransactionDto[]) => list.reduce((s, t) => s + t.netMinor, 0);
          return this.mock.ok<EarningsSummaryDto>({
            currency: 'INR',
            lifetimeNetMinor: sum(earnings),
            pendingMinor: sum(earnings.filter((t) => t.status === 'pending' || t.status === 'processing')),
            paidOutMinor: sum(payouts),
            thisMonthNetMinor: sum(earnings.filter((t) => toLocalDateString(new Date(t.createdAt)).startsWith(month))),
            todayNetMinor: sum(earnings.filter((t) => toLocalDateString(new Date(t.createdAt)) === today)),
            completedOrders: orders.filter((o) => o.status === 'delivered').length,
            lastPayout: payouts[0] ? { amountMinor: payouts[0].netMinor, paidAt: payouts[0].settledAt ?? payouts[0].createdAt } : null,
            asOf: ctx.now.toISOString(),
          });
        })
      )
    );
  }

  public listTransactions(query: TransactionQuery): Observable<Page<EarningTransactionDto>> {
    return this.mock.sendPage(() =>
      this.guard((ctx) =>
        this.mock.with(this.transactions(ctx), (txns) =>
          this.mock.page(
            txns.filter((t) => !query.type || t.type === query.type).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
            query
          )
        )
      )
    );
  }

  /* -------------------------------------------------------- Notifications */

  public listNotifications(query: PageQuery): Observable<Page<TailorNotificationDto>> {
    return this.mock.sendPage(() =>
      this.guard((ctx) => this.mock.with(this.notifications(ctx), (list) => this.mock.page(list, query)))
    );
  }

  public markNotificationsRead(ids: readonly string[]): Observable<{ updated: number }> {
    return this.mock.sendData(() =>
      this.guard((ctx) =>
        this.mock.with(this.notifications(ctx), (list) => {
          if (!Array.isArray(ids)) return this.mock.invalid([{ field: 'ids', message: 'ids must be a list' }]);
          const wanted = new Set(ids);
          const at = ctx.now.toISOString();
          let updated = 0;
          for (const n of list) {
            if (wanted.has(n.id) && !n.readAt) {
              this.mock.upsert(NOTIFICATIONS, { ...n, readAt: at });
              updated++;
            }
          }
          return this.mock.ok({ updated });
        })
      )
    );
  }

  /* -------------------------------------------------------------- Helpers */

  /** 401 without a valid session; 403 unless the user holds the tailor role, is acting as tailor and has a tailor account. */
  private guard<T>(handler: (ctx: Ctx) => Observable<ApiResponse<T>> | ApiResponse<T>): Observable<ApiResponse<T>> {
    const session = readSession();
    const expires = session ? Date.parse(String(session.expiresAt)) : NaN;
    if (!session || !Number.isFinite(expires) || expires < Date.now()) return this.mock.error(401);
    if (!(session.user.roles ?? ['customer']).includes('tailor')) return this.mock.error(403, 'This account is not registered as a tailor.');
    if (session.activeRole !== 'tailor') return this.mock.error(403, 'Switch to the tailor role to use the tailor app.');
    return this.mock.with(this.mock.fixture<TailorAccountDto>('tailor/me.json'), (account) =>
      account.userId === session.user.id ? handler({ account, now: new Date() }) : this.mock.error(403, 'No tailor account is linked to this user.')
    );
  }

  private withOrder<T>(id: string, handler: (order: TailorOrderDto, ctx: Ctx) => Observable<ApiResponse<T>> | ApiResponse<T>): Observable<ApiResponse<T>> {
    return this.guard((ctx) =>
      this.mock.with(this.orders(ctx), (orders) => {
        const order = orders.find((o) => o.id === id);
        return order ? handler(order, ctx) : this.mock.error(404, 'This order was not found.');
      })
    );
  }

  private notOpen(order: TailorOrderDto): Observable<ApiResponse<never>> {
    return this.mock.error(409, `This request is no longer open (${TAILOR_STATUS_INFO[order.status].label.toLowerCase()}).`);
  }

  /** 409 unless the order is accepted and some item still needs measurements. */
  private measuringBlocked(order: TailorOrderDto, snap: MeasurementSnapshot, lookups: TailorLookupsDto): Observable<ApiResponse<never>> | null {
    if (order.status === 'requested') return this.mock.error(409, 'Accept the order before arranging measurements.');
    if (order.status !== 'accepted') return this.mock.error(409, 'Measurements can no longer be changed for this order.');
    if (this.store.workflow(order, snap, lookups, false).canStartStitching) return this.mock.error(409, 'All measurements are already approved.');
    return null;
  }

  private workflowAfterWrite(order: TailorOrderDto, lookups: TailorLookupsDto, message: string): Observable<ApiResponse<OrderWorkflowDto>> {
    return this.store.snapshot().pipe(map((snap) => this.mock.ok(this.store.workflow(order, snap, lookups, true), message)));
  }

  /** Tells the customer once every tailor of the order declined (their notifications come from the order's status history). */
  private notifyCustomerOfDecline(order: TailorOrderDto, reason: string): void {
    const local = this.localOrders().find((o) => o.id === order.orderId);
    if (!local) return;
    const parts = local.tailors.map((t) =>
      t.tailorId === order.tailorId ? order.status : (this.mock.findWritten<TailorOrderDto>(ORDERS, deviceOrderId(local.id, t.tailorId))?.status ?? 'requested')
    );
    if (parts.every((p) => p === 'rejected' || p === 'expired' || p === 'cancelled')) this.orderService.recordTailorDecline(local.id, reason);
  }

  private lookups(): Observable<TailorLookupsDto> {
    return this.mock.fixture<TailorLookupsDto>('tailor/lookups.json');
  }

  private availability(ctx: Ctx): Observable<TailorAvailabilityDto> {
    return this.mockData.load<TailorCapacity[]>(CAPACITY, []).pipe(
      take(1),
      map((all) => {
        const now = ctx.now.toISOString();
        const record = all.find((c) => c.tailorId === ctx.account.tailorId) ?? {
          id: `tc_${ctx.account.tailorId.replace(/^tailor_/, '')}`,
          tailorId: ctx.account.tailorId,
          dailyCapacityHours: 8,
          workingDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
          isAcceptingOrders: true,
          createdAt: now,
          updatedAt: now,
        };
        return { ...record, workingHours: record.workingHours ?? DEFAULT_HOURS } as TailorAvailabilityDto;
      })
    );
  }

  /** The tailor's orders: the seed, plus the orders customers placed on this device. */
  private orders(ctx: Ctx): Observable<TailorOrderDto[]> {
    return this.allOrders().pipe(map((all) => all.filter((o) => o.tailorId === ctx.account.tailorId)));
  }

  /**
   * MOCK SERVER INTERNAL — every tailor order (all tailors) with its measurement
   * summary; the customer and staff mock data sources read orders through this.
   */
  public allOrders(): Observable<TailorOrderDto[]> {
    return combineLatest([this.mock.table<TailorOrderDto>(ORDERS), this.lookups(), this.store.snapshot()]).pipe(
      take(1),
      map(([table, lookups, snap]) => {
        const ids = new Set(table.map((o) => o.id));
        const device = this.deviceOrders(lookups.acceptWindowHours).filter((o) => !ids.has(o.id));
        // A customer can cancel until stitching starts: reflect it on orders already written.
        return [...table.map((o) => this.withCustomerCancellation(o)), ...device].map((o) => this.store.decorate(o, snap));
      })
    );
  }

  private localOrders(): Order[] {
    return this.orderService.orders();
  }

  private deviceOrders(acceptWindowHours: number): TailorOrderDto[] {
    const result: TailorOrderDto[] = [];
    for (const order of this.localOrders()) {
      if (order.status === 'payment_pending') continue; // unpaid online orders are not sent to tailors
      for (const part of order.tailors) {
        result.push(this.fromCustomerOrder(order, part.tailorId, part.deliveryDate ?? order.estimatedDeliveryDate, acceptWindowHours));
      }
    }
    return result;
  }

  private fromCustomerOrder(order: Order, tailorId: string, dueDate: string | null, acceptWindowHours: number): TailorOrderDto {
    const id = deviceOrderId(order.id, tailorId);
    const items = order.items
      .filter((i) => i.tailorId === tailorId)
      .map((i) => ({
        id: i.cartItemId,
        articleId: i.articleId,
        articleName: i.articleName,
        fabricId: i.fabricId,
        variantId: i.variantId,
        fabricName: i.fabricName,
        colorName: i.colorName,
        imageUrl: i.image,
        quantity: i.quantity,
        stitchingUnitPriceMinor: toMinorUnits(i.stitchingUnitPrice ?? 0),
        approvedMeasurementId: null,
      }));
    const status: TailorOrderStatus = order.status === 'cancelled' ? 'cancelled' : 'requested';
    const history: TailorOrderStatusEvent[] = [{ status: 'requested', at: order.createdAt, note: null }];
    if (status === 'cancelled') history.push({ status: 'cancelled', at: order.updatedAt, note: 'Cancelled by the customer' });
    return {
      id,
      orderId: order.id,
      orderNumber: order.orderNumber,
      tailorId,
      status,
      statusHistory: history,
      customer: { id: order.userId, name: order.deliveryAddress.recipientName, phoneNumber: order.deliveryAddress.phoneNumber },
      items,
      deliveryAddress: {
        recipientName: order.deliveryAddress.recipientName,
        phoneNumber: order.deliveryAddress.phoneNumber,
        line1: order.deliveryAddress.line1,
        line2: order.deliveryAddress.line2,
        landmark: order.deliveryAddress.landmark,
        city: order.deliveryAddress.city,
        state: order.deliveryAddress.state,
        postalCode: order.deliveryAddress.postalCode,
        countryCode: order.deliveryAddress.countryCode,
        coordinates: order.deliveryAddress.coordinates,
      },
      currency: order.billing.currency,
      stitchingTotalMinor: items.reduce((s, i) => s + i.stitchingUnitPriceMinor * i.quantity, 0),
      requestedAt: order.createdAt,
      respondBy: new Date(Date.parse(order.createdAt) + acceptWindowHours * 3_600_000).toISOString(),
      acceptedAt: null,
      dueDate: dueDate ?? toLocalDateString(new Date(Date.parse(order.createdAt) + 7 * 86_400_000)),
      deliveredAt: null,
      trial: null,
      rejection: null,
      measurement: { status: 'pending', approvedItems: 0, totalItems: items.length, canStartStitching: false },
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
    };
  }

  private withCustomerCancellation(order: TailorOrderDto): TailorOrderDto {
    if (order.status !== 'requested' && order.status !== 'accepted') return order;
    const local = this.localOrders().find((o) => o.id === order.orderId);
    if (local?.status !== 'cancelled') return order;
    return { ...order, ...this.event(order, 'cancelled', local.updatedAt, 'Cancelled by the customer') };
  }

  private event(order: TailorOrderDto, status: TailorOrderStatus, at: string, note: string | null): Pick<TailorOrderDto, 'status' | 'statusHistory' | 'updatedAt'> {
    return { status, statusHistory: [...order.statusHistory, { status, at, note }], updatedAt: at };
  }

  /** Writes the order and, for an order placed on this device, moves the customer's order forward. */
  private save(order: TailorOrderDto): TailorOrderDto {
    this.mock.upsert(ORDERS, order);
    const local = this.localOrders().find((o) => o.id === order.orderId);
    if (local) {
      const parts = local.tailors.map((t) =>
        t.tailorId === order.tailorId ? order.status : (this.mock.findWritten<TailorOrderDto>(ORDERS, deviceOrderId(local.id, t.tailorId))?.status ?? 'requested')
      );
      const status = customerStatusFromParts(parts);
      const last = order.statusHistory[order.statusHistory.length - 1];
      if (status && CUSTOMER_STATUS_FOR[order.status] === status) {
        this.orderService.recordFulfilmentStatus(local.id, status, order.status === 'trial_scheduled' ? last.note : null);
      } else if (status) {
        this.orderService.recordFulfilmentStatus(local.id, status, null);
      }
    }
    return order;
  }

  private recordEarning(order: TailorOrderDto, ctx: Ctx): void {
    const gross = order.stitchingTotalMinor;
    const fee = Math.round((gross * ctx.account.commissionRateBps) / 10_000);
    this.mock.upsert<EarningTransactionDto>(TRANSACTIONS, {
      id: `txn_earn_${order.id.replace(/^tord_/, '')}`,
      tailorId: order.tailorId,
      type: 'order_earning',
      status: 'pending',
      tailorOrderId: order.id,
      orderNumber: order.orderNumber,
      grossMinor: gross,
      platformFeeMinor: fee,
      netMinor: gross - fee,
      currency: order.currency,
      payoutReference: null,
      createdAt: ctx.now.toISOString(),
      settledAt: null,
    });
  }

  private transactions(ctx: Ctx): Observable<EarningTransactionDto[]> {
    return this.mock.table<EarningTransactionDto>(TRANSACTIONS).pipe(
      take(1),
      map((all) => all.filter((t) => t.tailorId === ctx.account.tailorId))
    );
  }

  private notifications(ctx: Ctx): Observable<TailorNotificationDto[]> {
    return combineLatest([this.mock.table<TailorNotificationDto>(NOTIFICATIONS), this.orders(ctx), this.store.snapshot()]).pipe(
      take(1),
      map(([table, orders, snap]) => {
        const mine = table.filter((n) => n.tailorId === ctx.account.tailorId);
        const ids = new Set(mine.map((n) => n.id));
        const derived: TailorNotificationDto[] = [];
        for (const o of orders.filter((x) => x.id.startsWith('tord_dev_'))) {
          derived.push(notification(`ntf_req_${o.id}`, 'order_request', o, o.requestedAt));
          const cancelled = o.statusHistory.find((h) => h.status === 'cancelled');
          if (cancelled) derived.push(notification(`ntf_cancel_${o.id}`, 'order_cancelled', o, cancelled.at));
        }
        // Measurement events of the tailor's orders (any order, seeded or placed on this device).
        for (const r of snap.records.filter((x) => x.source === 'staff_visit' && x.submittedAt)) {
          const o = orders.find((x) => x.id === r.tailorOrderId);
          if (!o) continue;
          derived.push(notification(`ntf_msub_${r.id}`, 'measurement_submitted', o, r.submittedAt!));
          if (r.customerApproval.status === 'approved' && r.customerApproval.at) derived.push(notification(`ntf_mok_${r.id}`, 'measurement_approved', o, r.customerApproval.at));
          if (r.customerApproval.status === 'correction_requested' && r.customerApproval.at) {
            derived.push(notification(`ntf_mfix_${r.id}`, 'measurement_correction', o, r.customerApproval.at));
          }
        }
        return [...mine, ...derived.filter((n) => !ids.has(n.id))].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      })
    );
  }
}

/** Id of the tailor's part of an order placed on this device. */
export function deviceOrderId(orderId: string, tailorId: string): string {
  return `tord_dev_${orderId.replace(/^ord_/, '')}_${tailorId}`;
}

function notification(id: string, type: TailorNotificationDto['type'], order: TailorOrderDto, createdAt: string): TailorNotificationDto {
  return { id, tailorId: order.tailorId, type, tailorOrderId: order.id, orderNumber: order.orderNumber, amountMinor: null, createdAt, readAt: null };
}

function readSession(): AuthSession | null {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as AuthSession | null;
  } catch {
    return null;
  }
}
