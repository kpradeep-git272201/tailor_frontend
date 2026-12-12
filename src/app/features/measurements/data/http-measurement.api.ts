import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client.service';
import { API_ENDPOINTS } from '../../../core/api/api-endpoints';
import {
  ChooseMethodRequest,
  OrderWorkflowDto,
  RequestCorrectionRequest,
  RequestRescheduleInput,
  SaveMeasurementsRequest,
  ScheduleVisitRequest,
  StaffAssignmentDto,
} from '../models/measurement-workflow.models';
import type { MeasurementApi } from './measurement.api';

const C = API_ENDPOINTS.measurements;
const S = API_ENDPOINTS.staff;

/** MeasurementApi over HTTP (the backend). */
@Injectable({
  providedIn: 'root',
})
export class HttpMeasurementApi implements MeasurementApi {
  private readonly api = inject(ApiClient);

  public listOrderWorkflows(): Observable<OrderWorkflowDto[]> {
    return this.api.get(C.orders);
  }
  public getOrderWorkflow(tailorOrderId: string): Observable<OrderWorkflowDto> {
    return this.api.get(C.order(tailorOrderId));
  }
  public chooseMethod(tailorOrderId: string, itemId: string, request: ChooseMethodRequest): Observable<OrderWorkflowDto> {
    return this.api.post(C.method(tailorOrderId, itemId), request);
  }
  public approveRecord(recordId: string): Observable<OrderWorkflowDto> {
    return this.api.post(C.approve(recordId));
  }
  public requestCorrection(recordId: string, request: RequestCorrectionRequest): Observable<OrderWorkflowDto> {
    return this.api.post(C.correction(recordId), request);
  }
  public requestReschedule(tailorOrderId: string, request: RequestRescheduleInput): Observable<OrderWorkflowDto> {
    return this.api.post(C.reschedule(tailorOrderId), request);
  }

  public listStaffAssignments(): Observable<StaffAssignmentDto[]> {
    return this.api.get(S.assignments);
  }
  public getStaffAssignment(id: string): Observable<StaffAssignmentDto> {
    return this.api.get(S.assignment(id));
  }
  public scheduleVisit(id: string, request: ScheduleVisitRequest): Observable<StaffAssignmentDto> {
    return this.api.post(S.visits(id), request);
  }
  public confirmVisit(id: string): Observable<StaffAssignmentDto> {
    return this.api.post(S.confirmVisit(id));
  }
  public startVisit(id: string): Observable<StaffAssignmentDto> {
    return this.api.post(S.startVisit(id));
  }
  public saveDraft(id: string, itemId: string, request: SaveMeasurementsRequest): Observable<StaffAssignmentDto> {
    return this.api.put(S.draft(id, itemId), request);
  }
  public submitMeasurements(id: string, itemId: string, request: SaveMeasurementsRequest): Observable<StaffAssignmentDto> {
    return this.api.post(S.submit(id, itemId), request);
  }
}
