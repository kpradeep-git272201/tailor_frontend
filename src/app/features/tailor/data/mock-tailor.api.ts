import { Injectable, inject } from '@angular/core';
import { Observable, combineLatest, map, take } from 'rxjs';
import { MockApi } from '../../../core/mock/mock-api.service';
import { MockDb } from '../../../core/mock/mock-db.service';
import { ApiResponse, Page, PageQuery } from '../../../core/api/api.models';
import { AuthSession } from '../../../core/auth/auth.models';
import { MeasurementProfile } from '../../customer/models/account.models';
import { Article } from '../../products/models/article.models';
import { Order } from '../../orders/models/order.models';
import {
  EarningTransactionDto,
  EarningsSummaryDto,
  OrderMeasurementDto,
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
import { isArray, readStore } from '../../../shared/utils/local-store.utils';
import {
  CUSTOMER_STATUS_FOR,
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
const MEASUREMENTS = 'tailor/order-measurements.json';
const TRANSACTIONS = 'tailor/earnings/transactions.json';
const NOTIFICATIONS = 'tailor/notifications.json';
const CAPACITY = 'tailors/tailor-capacity.json';
const PRICING = 'tailors/tailor-pricing.json';
const SESSION_KEY = 'tailor_app_session';
const MEASUREMENTS_KEY = 'tailor_app_measurements';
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

  public acceptOrder(id: string): Observable<TailorOrderDto> {
    return this.mock.sendData(() =>
      this.withOrder(id, (order, ctx) => {
        if (order.status !== 'requested') return this.notOpen(order);
        const at = ctx.now.toISOString();
        return this.mock.ok(this.save({ ...order, ...this.event(order, 'accepted', at, 'Accepted by the tailor'), acceptedAt: at }), 'Order accepted.');
      })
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
          return this.mock.ok(
            this.save({ ...order, ...this.event(order, 'rejected', at, note), rejection: { reasonCode: request.reasonCode, note, rejectedAt: at } }),
            'Order declined.'
          );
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

  public getOrderMeasurements(id: string): Observable<OrderMeasurementDto[]> {
    return this.mock.sendData(() =>
      this.withOrder(id, (order) =>
        this.mock.with(this.mock.table<OrderMeasurementDto>(MEASUREMENTS), (seed) => {
          const seeded = seed.filter((m) => m.tailorOrderId === order.id);
          return this.mock.ok(seeded.length ? seeded : this.deviceMeasurements(order));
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
    return combineLatest([this.mock.table<TailorOrderDto>(ORDERS), this.lookups()]).pipe(
      take(1),
      map(([table, lookups]) => {
        const mine = table.filter((o) => o.tailorId === ctx.account.tailorId);
        const ids = new Set(mine.map((o) => o.id));
        const device = this.deviceOrders(ctx.account.tailorId, lookups.acceptWindowHours).filter((o) => !ids.has(o.id));
        // A customer can cancel until stitching starts: reflect it on orders already written.
        return [...mine.map((o) => this.withCustomerCancellation(o)), ...device];
      })
    );
  }

  private localOrders(): Order[] {
    return this.orderService.orders();
  }

  private deviceOrders(tailorId: string, acceptWindowHours: number): TailorOrderDto[] {
    const result: TailorOrderDto[] = [];
    for (const order of this.localOrders()) {
      if (order.status === 'payment_pending') continue; // unpaid online orders are not sent to tailors
      const part = order.tailors.find((t) => t.tailorId === tailorId);
      if (!part) continue;
      result.push(this.fromCustomerOrder(order, tailorId, part.deliveryDate ?? order.estimatedDeliveryDate, acceptWindowHours));
    }
    return result;
  }

  private fromCustomerOrder(order: Order, tailorId: string, dueDate: string | null, acceptWindowHours: number): TailorOrderDto {
    const id = deviceOrderId(order.id, tailorId);
    const measurements = this.savedMeasurements(order.userId);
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
        measurementProfileId: latestFor(measurements, i.articleId) ? `omsr_dev_${i.cartItemId}` : null,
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
    return combineLatest([this.mock.table<TailorNotificationDto>(NOTIFICATIONS), this.orders(ctx)]).pipe(
      take(1),
      map(([table, orders]) => {
        const mine = table.filter((n) => n.tailorId === ctx.account.tailorId);
        const ids = new Set(mine.map((n) => n.id));
        const derived: TailorNotificationDto[] = [];
        for (const o of orders.filter((x) => x.id.startsWith('tord_dev_'))) {
          derived.push(notification(`ntf_req_${o.id}`, 'order_request', o, o.requestedAt));
          const cancelled = o.statusHistory.find((h) => h.status === 'cancelled');
          if (cancelled) derived.push(notification(`ntf_cancel_${o.id}`, 'order_cancelled', o, cancelled.at));
        }
        return [...mine, ...derived.filter((n) => !ids.has(n.id))].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      })
    );
  }

  private savedMeasurements(userId: string | null): MeasurementProfile[] {
    if (!userId) return [];
    return (readStore<unknown[]>(MEASUREMENTS_KEY, [], isArray) as MeasurementProfile[]).filter((m) => m?.userId === userId && !!m.values);
  }

  private deviceMeasurements(order: TailorOrderDto): OrderMeasurementDto[] {
    const saved = this.savedMeasurements(order.customer.id);
    return order.items.flatMap((item) => {
      const set = latestFor(saved, item.articleId);
      return set
        ? [
            {
              id: `omsr_dev_${item.id}`,
              tailorOrderId: order.id,
              orderItemId: item.id,
              articleId: item.articleId,
              source: 'customer_profile' as const,
              profileName: set.name,
              unit: set.unit,
              values: set.values,
              notes: set.notes,
              takenAt: set.updatedAt,
            },
          ]
        : [];
    });
  }
}

/** Id of the tailor's part of an order placed on this device. */
export function deviceOrderId(orderId: string, tailorId: string): string {
  return `tord_dev_${orderId.replace(/^ord_/, '')}_${tailorId}`;
}

function latestFor(list: MeasurementProfile[], articleId: string): MeasurementProfile | undefined {
  return list.filter((m) => m.articleId === articleId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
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
