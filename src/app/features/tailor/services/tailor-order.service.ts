import { Injectable, inject } from '@angular/core';
import { Observable, Subject, combineLatest, map, tap } from 'rxjs';
import { Page } from '../../../core/api/api.models';
import { TailorApi } from '../data/tailor.api';
import { MeasurementTemplate } from '../../customer/models/account.models';
import {
  RequestCorrectionRequest,
  AssignStaffRequest,
  MeasurementStaffDto,
  OrderWorkflowDto,
  PartnerCompanyDto,
  PartnerRequestInput,
  SaveMeasurementsRequest,
  ScheduleVisitRequest,
  StaffAssignmentDto,
} from '../../measurements/models/measurement-workflow.models';
import {
  RejectTailorOrderRequest,
  ScheduleTrialRequest,
  TailorOrderDto,
  TailorOrderQuery,
  TailorMeasurementFilter,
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
  public listGroup(group: TailorOrderGroup, page: number, pageSize = 10, measurement: TailorMeasurementFilter | null = null): Observable<Page<TailorOrderDto>> {
    const sort = group === 'stitching' || group === 'trial' || group === 'ready' ? 'due_date' : group === 'new' ? '-requested_at' : '-updated_at';
    return this.api.listOrders({ status: TAILOR_ORDER_GROUPS[group].statuses, sort, page, pageSize, ...(group === 'measurements' && measurement ? { measurement } : {}) });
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

  public reportProgress(id: string, status: TailorProgressStatus, note: string | null = null, alteration: { details: string; readyBy: string } | null = null): Observable<TailorOrderDto> {
    return this.api.updateOrderStatus(id, { status, note, ...(alteration ? { alteration } : {}) }).pipe(tap(() => this.changed$.next()));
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

  /** Active third-party measurement companies. */
  public listPartners(): Observable<PartnerCompanyDto[]> {
    return this.api.listPartners();
  }

  public requestPartner(id: string, request: PartnerRequestInput): Observable<OrderWorkflowDto> {
    return this.api.requestPartnerMeasurement(id, request).pipe(tap(() => this.changed$.next()));
  }

  public cancelPartnerRequest(id: string): Observable<OrderWorkflowDto> {
    return this.api.cancelPartnerRequest(id).pipe(tap(() => this.changed$.next()));
  }

  public acceptRemeasurement(id: string, requestId: string): Observable<OrderWorkflowDto> {
    return this.api.acceptRemeasurement(id, requestId).pipe(tap(() => this.changed$.next()));
  }

  /** Accepts the submitted measurements of an item (only the tailor can; stitching needs every item approved). */
  public approveMeasurement(id: string, recordId: string): Observable<OrderWorkflowDto> {
    return this.api.approveMeasurement(id, recordId).pipe(tap(() => this.changed$.next()));
  }

  /** Sends the submitted measurements back to the collector for correction / re-measurement. */
  public requestMeasurementCorrection(id: string, recordId: string, request: RequestCorrectionRequest): Observable<OrderWorkflowDto> {
    return this.api.requestMeasurementCorrection(id, recordId, request).pipe(tap(() => this.changed$.next()));
  }

  /** The tailor's own measurement job (self measurement). */
  public getSelfJob(id: string): Observable<StaffAssignmentDto> {
    return this.api.getSelfMeasurementJob(id);
  }

  public saveSelfDraft(id: string, itemId: string, request: SaveMeasurementsRequest): Observable<StaffAssignmentDto> {
    return this.api.saveSelfDraft(id, itemId, request).pipe(tap(() => this.changed$.next()));
  }

  public submitSelf(id: string, itemId: string, request: SaveMeasurementsRequest): Observable<StaffAssignmentDto> {
    return this.api.submitSelfMeasurements(id, itemId, request).pipe(tap(() => this.changed$.next()));
  }

  public scheduleTrial(id: string, request: ScheduleTrialRequest): Observable<TailorOrderDto> {
    return this.api.scheduleTrial(id, request).pipe(tap(() => this.changed$.next()));
  }

  private templates(): Observable<MeasurementTemplate[]> {
    return this.measurementService.getTemplates().pipe(map((t) => t ?? []));
  }
}
