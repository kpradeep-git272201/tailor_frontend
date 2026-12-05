import { Injectable, inject } from '@angular/core';
import { Observable, Subject, combineLatest, map, tap } from 'rxjs';
import { Page } from '../../../core/api/api.models';
import { TailorApi } from '../data/tailor.api';
import { MeasurementTemplate } from '../../customer/models/account.models';
import {
  OrderMeasurementDto,
  RejectTailorOrderRequest,
  ScheduleTrialRequest,
  TailorOrderDto,
  TailorOrderItemDto,
  TailorOrderQuery,
  TailorProgressStatus,
} from '../models/tailor-portal.models';
import { ACTIVE_STATUSES, TAILOR_ORDER_GROUPS, TailorOrderGroup, WORK_STATUSES } from '../utils/tailor-order.utils';
import { MeasurementService } from '../../customer/services/measurement.service';

export interface MeasurementRow {
  label: string;
  value: number;
}

export interface ItemMeasurements {
  item: TailorOrderItemDto;
  /** null: the customer has not shared measurements for this item. */
  set: OrderMeasurementDto | null;
  rows: MeasurementRow[];
}

export interface TailorOrderDetail {
  order: TailorOrderDto;
  measurements: ItemMeasurements[];
}

/**
 * TailorOrderService — the tailor's orders: lists, details with the customer's
 * measurements, and the actions (accept, decline, report progress, schedule a trial).
 * Every action re-reads nothing itself: `changes$` tells open pages to reload.
 */
@Injectable({
  providedIn: 'root',
})
export class TailorOrderService {
  private readonly api = inject(TailorApi);
  private readonly measurementService = inject(MeasurementService);
  private readonly changed$ = new Subject<void>();

  /** Emits after any order changed. */
  public readonly changes$ = this.changed$.asObservable();

  public listOrders(query: TailorOrderQuery): Observable<Page<TailorOrderDto>> {
    return this.api.listOrders(query);
  }

  /** One tab of My Orders. */
  public listGroup(group: TailorOrderGroup, page: number, pageSize = 10): Observable<Page<TailorOrderDto>> {
    const sort = group === 'active' ? 'due_date' : group === 'new' ? '-requested_at' : '-updated_at';
    return this.api.listOrders({ status: TAILOR_ORDER_GROUPS[group].statuses, sort, page, pageSize });
  }

  /** Requests and active orders (dashboard), soonest due first. */
  public getOpenOrders(): Observable<TailorOrderDto[]> {
    return this.api.listOrders({ status: ['requested', ...ACTIVE_STATUSES], sort: 'due_date', pageSize: 100 }).pipe(map((p) => p.items));
  }

  /** Stitching still to do (My Work). */
  public getWorkOrders(): Observable<TailorOrderDto[]> {
    return this.api.listOrders({ status: WORK_STATUSES, sort: 'due_date', pageSize: 100 }).pipe(map((p) => p.items));
  }

  public getOrderDetail(id: string): Observable<TailorOrderDetail> {
    return combineLatest([this.api.getOrder(id), this.api.getOrderMeasurements(id), this.templates()]).pipe(
      map(([order, sets, templates]) => ({
        order,
        measurements: order.items.map((item) => {
          const set = sets.find((s) => s.orderItemId === item.id) ?? null;
          return { item, set, rows: set ? measurementRows(set, templates) : [] };
        }),
      }))
    );
  }

  public accept(id: string): Observable<TailorOrderDto> {
    return this.api.acceptOrder(id).pipe(tap(() => this.changed$.next()));
  }

  public reject(id: string, request: RejectTailorOrderRequest): Observable<TailorOrderDto> {
    return this.api.rejectOrder(id, request).pipe(tap(() => this.changed$.next()));
  }

  public reportProgress(id: string, status: TailorProgressStatus, note: string | null = null): Observable<TailorOrderDto> {
    return this.api.updateOrderStatus(id, { status, note }).pipe(tap(() => this.changed$.next()));
  }

  public scheduleTrial(id: string, request: ScheduleTrialRequest): Observable<TailorOrderDto> {
    return this.api.scheduleTrial(id, request).pipe(tap(() => this.changed$.next()));
  }

  private templates(): Observable<MeasurementTemplate[]> {
    return this.measurementService.getTemplates().pipe(map((t) => t ?? []));
  }
}

/** The set's values in the template's field order, labelled (unknown fields last, by id). */
export function measurementRows(set: OrderMeasurementDto, templates: readonly MeasurementTemplate[]): MeasurementRow[] {
  const fields = templates.find((t) => t.articleId === set.articleId)?.fields ?? [];
  const known = fields.filter((f) => set.values[f.id] !== undefined).map((f) => ({ label: f.label, value: set.values[f.id] }));
  const ids = new Set(fields.map((f) => f.id));
  const extra = Object.keys(set.values)
    .filter((k) => !ids.has(k))
    .map((k) => ({ label: k, value: set.values[k] }));
  return [...known, ...extra];
}
