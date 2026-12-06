import { Injectable, inject } from '@angular/core';
import { Observable, Subject, combineLatest, map, tap } from 'rxjs';
import { Page } from '../../../core/api/api.models';
import { TailorApi } from '../data/tailor.api';
import { MeasurementTemplate } from '../../customer/models/account.models';
import { AssignStaffRequest, MeasurementStaffDto, OrderWorkflowDto, ScheduleVisitRequest } from '../../measurements/models/measurement-workflow.models';
import {
  RejectTailorOrderRequest,
  ScheduleTrialRequest,
  TailorOrderDto,
  TailorOrderQuery,
  TailorProgressStatus,
} from '../models/tailor-portal.models';
import { ACTIVE_STATUSES, TAILOR_ORDER_GROUPS, TailorOrderGroup, WORK_STATUSES } from '../utils/tailor-order.utils';
import { MeasurementService } from '../../customer/services/measurement.service';

export interface TailorOrderDetail {
  order: TailorOrderDto;
  workflow: OrderWorkflowDto;
  /** Every template version (records keep the version they were taken with). */
  templates: MeasurementTemplate[];
}

/**
 * TailorOrderService — the tailor's orders: lists, details with the measurement
 * workflow, and the actions (accept, decline, assign measurement staff, schedule the
 * measurement visit, report progress, schedule a trial).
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
    return combineLatest([this.api.getOrder(id), this.api.getMeasurementWorkflow(id), this.templates()]).pipe(
      map(([order, workflow, templates]) => ({ order, workflow, templates }))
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

  /** The tailor's active measurement staff. */
  public listStaff(): Observable<MeasurementStaffDto[]> {
    return this.api.listStaff();
  }

  public assignStaff(id: string, request: AssignStaffRequest): Observable<OrderWorkflowDto> {
    return this.api.assignMeasurementStaff(id, request).pipe(tap(() => this.changed$.next()));
  }

  public scheduleVisit(id: string, request: ScheduleVisitRequest): Observable<OrderWorkflowDto> {
    return this.api.scheduleMeasurementVisit(id, request).pipe(tap(() => this.changed$.next()));
  }

  public scheduleTrial(id: string, request: ScheduleTrialRequest): Observable<TailorOrderDto> {
    return this.api.scheduleTrial(id, request).pipe(tap(() => this.changed$.next()));
  }

  private templates(): Observable<MeasurementTemplate[]> {
    return this.measurementService.getTemplates().pipe(map((t) => t ?? []));
  }
}
