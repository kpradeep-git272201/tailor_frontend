import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_CONFIG } from '../../../core/api/api.config';
import {
  ChooseMethodRequest,
  OrderWorkflowDto,
  RequestCorrectionRequest,
  RequestRescheduleInput,
  SaveMeasurementsRequest,
  ScheduleVisitRequest,
  StaffAssignmentDto,
} from '../models/measurement-workflow.models';
import { HttpMeasurementApi } from './http-measurement.api';
import { MockMeasurementApi } from './mock-measurement.api';

/**
 * Measurement workflow data source for the customer (/api/v1/measurements/*) and the
 * measurement staff (/api/v1/staff/*). The tailor's side is in TailorApi.
 * `environment.api.dataSource` picks MockMeasurementApi or HttpMeasurementApi.
 * Errors with ApiError (401, 403 wrong role, 404 not yours, 409 wrong state, 422 validation).
 */
@Injectable({
  providedIn: 'root',
  useFactory: () => (inject(API_CONFIG).dataSource === 'http' ? inject(HttpMeasurementApi) : inject(MockMeasurementApi)),
})
export abstract class MeasurementApi {
  /* ------------------------------------------------------------ Customer */

  /** GET /measurements/orders — the workflow of each of the customer's tailor orders (no drafts). */
  public abstract listOrderWorkflows(): Observable<OrderWorkflowDto[]>;
  /** GET /measurements/orders/{tailorOrderId} */
  public abstract getOrderWorkflow(tailorOrderId: string): Observable<OrderWorkflowDto>;
  /** POST /measurements/orders/{tailorOrderId}/items/{itemId}/method — reuse saved measurements, or a visit */
  public abstract chooseMethod(tailorOrderId: string, itemId: string, request: ChooseMethodRequest): Observable<OrderWorkflowDto>;
  /** POST /measurements/records/{id}/approve — the latest version, while it waits for approval */
  public abstract approveRecord(recordId: string): Observable<OrderWorkflowDto>;
  /** POST /measurements/records/{id}/correction */
  public abstract requestCorrection(recordId: string, request: RequestCorrectionRequest): Observable<OrderWorkflowDto>;
  /** POST /measurements/orders/{tailorOrderId}/reschedule — the visit did not happen; the tailor must accept and arrange a new one */
  public abstract requestReschedule(tailorOrderId: string, request: RequestRescheduleInput): Observable<OrderWorkflowDto>;

  /* --------------------------------------------------------------- Staff */

  /** GET /staff/assignments — the signed-in staff member's assignments only */
  public abstract listStaffAssignments(): Observable<StaffAssignmentDto[]>;
  /** GET /staff/assignments/{id} — with the staff member's drafts */
  public abstract getStaffAssignment(id: string): Observable<StaffAssignmentDto>;
  /** POST /staff/assignments/{id}/visits — schedule or reschedule the visit */
  public abstract scheduleVisit(id: string, request: ScheduleVisitRequest): Observable<StaffAssignmentDto>;
  /** POST /staff/assignments/{id}/visit/confirm */
  public abstract confirmVisit(id: string): Observable<StaffAssignmentDto>;
  /** POST /staff/assignments/{id}/visit/start */
  public abstract startVisit(id: string): Observable<StaffAssignmentDto>;
  /** PUT /staff/assignments/{id}/items/{itemId}/measurements — save a draft (not shown to the customer) */
  public abstract saveDraft(id: string, itemId: string, request: SaveMeasurementsRequest): Observable<StaffAssignmentDto>;
  /** POST /staff/assignments/{id}/items/{itemId}/measurements/submit — a new version for the customer to approve */
  public abstract submitMeasurements(id: string, itemId: string, request: SaveMeasurementsRequest): Observable<StaffAssignmentDto>;
}
