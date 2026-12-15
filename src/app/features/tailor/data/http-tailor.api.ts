import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client.service';
import { API_ENDPOINTS } from '../../../core/api/api-endpoints';
import { Page, PageQuery } from '../../../core/api/api.models';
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
  TailorPricingDto,
  TransactionQuery,
  UpdateAvailabilityRequest,
  UpdatePricingRequest,
  UpdateTailorOrderStatusRequest,
} from '../models/tailor-portal.models';
import {
  RequestCorrectionRequest,
  AssignStaffRequest,
  MeasurementStaffDto,
  PartnerCompanyDto,
  PartnerRequestInput,
  SaveMeasurementsRequest,
  StaffAssignmentDto,
  OrderWorkflowDto,
  ScheduleVisitRequest,
} from '../../measurements/models/measurement-workflow.models';
import type { TailorApi } from './tailor.api';

const E = API_ENDPOINTS.tailor;

/** TailorApi over HTTP (the backend). */
@Injectable({
  providedIn: 'root',
})
export class HttpTailorApi implements TailorApi {
  private readonly api = inject(ApiClient);

  public getAccount(): Observable<TailorAccountDto> {
    return this.api.get(E.me);
  }
  public getLookups(): Observable<TailorLookupsDto> {
    return this.api.get(E.lookups);
  }
  public getAvailability(): Observable<TailorAvailabilityDto> {
    return this.api.get(E.availability);
  }
  public updateAvailability(request: UpdateAvailabilityRequest): Observable<TailorAvailabilityDto> {
    return this.api.patch(E.availability, request);
  }
  public getPricing(): Observable<TailorPricingDto[]> {
    return this.api.get(E.pricing);
  }
  public updatePricing(articleId: string, request: UpdatePricingRequest): Observable<TailorPricingDto> {
    return this.api.put(E.pricingItem(articleId), request);
  }
  public listOrders(query: TailorOrderQuery): Observable<Page<TailorOrderDto>> {
    return this.api.getPage(E.orders, { status: query.status, sort: query.sort, measurement: query.measurement, page: query.page, pageSize: query.pageSize });
  }
  public getOrder(id: string): Observable<TailorOrderDto> {
    return this.api.get(E.order(id));
  }
  public acceptOrder(id: string): Observable<TailorOrderDto> {
    return this.api.post(E.accept(id));
  }
  public rejectOrder(id: string, request: RejectTailorOrderRequest): Observable<TailorOrderDto> {
    return this.api.post(E.reject(id), request);
  }
  public updateOrderStatus(id: string, request: UpdateTailorOrderStatusRequest): Observable<TailorOrderDto> {
    return this.api.patch(E.status(id), request);
  }
  public scheduleTrial(id: string, request: ScheduleTrialRequest): Observable<TailorOrderDto> {
    return this.api.post(E.trial(id), request);
  }
  public listStaff(): Observable<MeasurementStaffDto[]> {
    return this.api.get(E.staff);
  }
  public getMeasurementWorkflow(id: string): Observable<OrderWorkflowDto> {
    return this.api.get(E.measurementWorkflow(id));
  }
  public assignMeasurementStaff(id: string, request: AssignStaffRequest): Observable<OrderWorkflowDto> {
    return this.api.post(E.measurementAssignment(id), request);
  }
  public scheduleMeasurementVisit(id: string, request: ScheduleVisitRequest): Observable<OrderWorkflowDto> {
    return this.api.post(E.measurementVisits(id), request);
  }
  public listPartners(): Observable<PartnerCompanyDto[]> {
    return this.api.get(E.partners);
  }
  public requestPartnerMeasurement(id: string, request: PartnerRequestInput): Observable<OrderWorkflowDto> {
    return this.api.post(E.partnerRequest(id), request);
  }
  public cancelPartnerRequest(id: string): Observable<OrderWorkflowDto> {
    return this.api.post(E.partnerRequestCancel(id));
  }
  public acceptRemeasurement(id: string, requestId: string): Observable<OrderWorkflowDto> {
    return this.api.post(E.remeasurementAccept(id, requestId));
  }
  public approveMeasurement(id: string, recordId: string): Observable<OrderWorkflowDto> {
    return this.api.post(E.measurementApprove(id, recordId));
  }
  public requestMeasurementCorrection(id: string, recordId: string, request: RequestCorrectionRequest): Observable<OrderWorkflowDto> {
    return this.api.post(E.measurementCorrection(id, recordId), request);
  }
  public getSelfMeasurementJob(id: string): Observable<StaffAssignmentDto> {
    return this.api.get(E.selfJob(id));
  }
  public saveSelfDraft(id: string, itemId: string, request: SaveMeasurementsRequest): Observable<StaffAssignmentDto> {
    return this.api.put(E.selfDraft(id, itemId), request);
  }
  public submitSelfMeasurements(id: string, itemId: string, request: SaveMeasurementsRequest): Observable<StaffAssignmentDto> {
    return this.api.post(E.selfSubmit(id, itemId), request);
  }
  public getEarningsSummary(): Observable<EarningsSummaryDto> {
    return this.api.get(E.earningsSummary);
  }
  public listTransactions(query: TransactionQuery): Observable<Page<EarningTransactionDto>> {
    return this.api.getPage(E.transactions, { type: query.type, page: query.page, pageSize: query.pageSize });
  }
  public listNotifications(query: PageQuery): Observable<Page<TailorNotificationDto>> {
    return this.api.getPage(E.notifications, { page: query.page, pageSize: query.pageSize });
  }
  public markNotificationsRead(ids: readonly string[]): Observable<{ updated: number }> {
    return this.api.post(E.notificationsRead, { ids });
  }
}
