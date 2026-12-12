import { Injectable, inject } from '@angular/core';
import { Observable, Subject, catchError, map, of, tap } from 'rxjs';
import { MeasurementTemplate } from '../../customer/models/account.models';
import { MeasurementService } from '../../customer/services/measurement.service';
import { MeasurementApi } from '../data/measurement.api';
import {
  ChooseMethodRequest,
  OrderWorkflowDto,
  RequestCorrectionRequest,
  RequestRescheduleInput,
  SaveMeasurementsRequest,
  ScheduleVisitRequest,
  StaffAssignmentDto,
} from '../models/measurement-workflow.models';

/**
 * MeasurementWorkflowService — the customer's and the measurement staff's side of
 * the order measurement workflow (the tailor's side is in TailorOrderService).
 * Every action emits on `changes$` so open pages reload.
 */
@Injectable({
  providedIn: 'root',
})
export class MeasurementWorkflowService {
  private readonly api = inject(MeasurementApi);
  private readonly measurements = inject(MeasurementService);
  private readonly changed$ = new Subject<void>();

  /** Emits after any measurement change. */
  public readonly changes$ = this.changed$.asObservable();

  /** Every template version (records keep the version they were taken with). */
  public templates(): Observable<MeasurementTemplate[]> {
    return this.measurements.getTemplates().pipe(map((t) => t ?? []));
  }

  /* ------------------------------------------------------------ Customer */

  public listOrderWorkflows(): Observable<OrderWorkflowDto[]> {
    return this.api.listOrderWorkflows();
  }

  /** The workflows of one customer order (one per tailor); an empty list when unavailable. */
  public workflowsOfOrder(orderId: string): Observable<OrderWorkflowDto[]> {
    return this.api.listOrderWorkflows().pipe(map((list) => list.filter((w) => w.orderId === orderId)));
  }

  /** Like workflowsOfOrder, but never errors (a list card can do without it). */
  public workflowsOrEmpty(): Observable<OrderWorkflowDto[]> {
    return this.api.listOrderWorkflows().pipe(catchError(() => of([])));
  }

  public getOrderWorkflow(tailorOrderId: string): Observable<OrderWorkflowDto> {
    return this.api.getOrderWorkflow(tailorOrderId);
  }

  public chooseMethod(tailorOrderId: string, itemId: string, request: ChooseMethodRequest): Observable<OrderWorkflowDto> {
    return this.api.chooseMethod(tailorOrderId, itemId, request).pipe(tap(() => this.changed$.next()));
  }

  public approve(recordId: string): Observable<OrderWorkflowDto> {
    return this.api.approveRecord(recordId).pipe(tap(() => this.changed$.next()));
  }

  public requestCorrection(recordId: string, request: RequestCorrectionRequest): Observable<OrderWorkflowDto> {
    return this.api.requestCorrection(recordId, request).pipe(tap(() => this.changed$.next()));
  }

  /** The measurement visit did not happen (staff did not come, the customer was away). */
  public requestReschedule(tailorOrderId: string, request: RequestRescheduleInput): Observable<OrderWorkflowDto> {
    return this.api.requestReschedule(tailorOrderId, request).pipe(tap(() => this.changed$.next()));
  }

  /* --------------------------------------------------------------- Staff */

  public listAssignments(): Observable<StaffAssignmentDto[]> {
    return this.api.listStaffAssignments();
  }

  public getAssignment(id: string): Observable<StaffAssignmentDto> {
    return this.api.getStaffAssignment(id);
  }

  public scheduleVisit(id: string, request: ScheduleVisitRequest): Observable<StaffAssignmentDto> {
    return this.api.scheduleVisit(id, request).pipe(tap(() => this.changed$.next()));
  }

  public confirmVisit(id: string): Observable<StaffAssignmentDto> {
    return this.api.confirmVisit(id).pipe(tap(() => this.changed$.next()));
  }

  public startVisit(id: string): Observable<StaffAssignmentDto> {
    return this.api.startVisit(id).pipe(tap(() => this.changed$.next()));
  }

  public saveDraft(id: string, itemId: string, request: SaveMeasurementsRequest): Observable<StaffAssignmentDto> {
    return this.api.saveDraft(id, itemId, request).pipe(tap(() => this.changed$.next()));
  }

  public submit(id: string, itemId: string, request: SaveMeasurementsRequest): Observable<StaffAssignmentDto> {
    return this.api.submitMeasurements(id, itemId, request).pipe(tap(() => this.changed$.next()));
  }
}
