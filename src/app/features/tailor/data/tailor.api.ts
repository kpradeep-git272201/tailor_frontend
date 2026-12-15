import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_CONFIG } from '../../../core/api/api.config';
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
  OrderWorkflowDto,
  PartnerCompanyDto,
  PartnerRequestInput,
  SaveMeasurementsRequest,
  ScheduleVisitRequest,
  StaffAssignmentDto,
} from '../../measurements/models/measurement-workflow.models';
import { HttpTailorApi } from './http-tailor.api';
import { MockTailorApi } from './mock-tailor.api';

/**
 * Tailor portal data source (/api/v1/tailor/*). The tailor services talk only to
 * this; `environment.api.dataSource` picks MockTailorApi or HttpTailorApi.
 * Every method errors with ApiError (401, 403, 404, 409 wrong status, 422 validation).
 */
@Injectable({
  providedIn: 'root',
  useFactory: () => (inject(API_CONFIG).dataSource === 'http' ? inject(HttpTailorApi) : inject(MockTailorApi)),
})
export abstract class TailorApi {
  /** GET /tailor/me */
  public abstract getAccount(): Observable<TailorAccountDto>;
  /** GET /tailor/lookups */
  public abstract getLookups(): Observable<TailorLookupsDto>;
  /** GET /tailor/me/availability */
  public abstract getAvailability(): Observable<TailorAvailabilityDto>;
  /** PATCH /tailor/me/availability */
  public abstract updateAvailability(request: UpdateAvailabilityRequest): Observable<TailorAvailabilityDto>;
  /** GET /tailor/me/pricing */
  public abstract getPricing(): Observable<TailorPricingDto[]>;
  /** PUT /tailor/me/pricing/{articleId} */
  public abstract updatePricing(articleId: string, request: UpdatePricingRequest): Observable<TailorPricingDto>;

  /** GET /tailor/orders */
  public abstract listOrders(query: TailorOrderQuery): Observable<Page<TailorOrderDto>>;
  /** GET /tailor/orders/{id} */
  public abstract getOrder(id: string): Observable<TailorOrderDto>;
  /** POST /tailor/orders/{id}/accept */
  public abstract acceptOrder(id: string): Observable<TailorOrderDto>;
  /** POST /tailor/orders/{id}/reject */
  public abstract rejectOrder(id: string, request: RejectTailorOrderRequest): Observable<TailorOrderDto>;
  /** PATCH /tailor/orders/{id}/status */
  public abstract updateOrderStatus(id: string, request: UpdateTailorOrderStatusRequest): Observable<TailorOrderDto>;
  /** POST /tailor/orders/{id}/trial */
  public abstract scheduleTrial(id: string, request: ScheduleTrialRequest): Observable<TailorOrderDto>;
  /** GET /tailor/staff — the tailor's active measurement staff */
  public abstract listStaff(): Observable<MeasurementStaffDto[]>;
  /** GET /tailor/orders/{id}/measurement-workflow — assignment, visits, versions (with drafts), timestamps */
  public abstract getMeasurementWorkflow(id: string): Observable<OrderWorkflowDto>;
  /**
   * POST /tailor/orders/{id}/measurement-assignment — assign or reassign who measures: one of
   * the tailor's active staff, or the tailor (`staffId` null). 409 unless accepted and not all
   * approved, while a partner request waits, or a re-measurement request is not accepted.
   */
  public abstract assignMeasurementStaff(id: string, request: AssignStaffRequest): Observable<OrderWorkflowDto>;
  /** POST /tailor/orders/{id}/measurement-visits — schedule or reschedule the visit (not for partner jobs) */
  public abstract scheduleMeasurementVisit(id: string, request: ScheduleVisitRequest): Observable<OrderWorkflowDto>;
  /** GET /tailor/partners — active third-party measurement companies */
  public abstract listPartners(): Observable<PartnerCompanyDto[]>;
  /** POST /tailor/orders/{id}/partner-request — ask a measurement company to take the measurements */
  public abstract requestPartnerMeasurement(id: string, request: PartnerRequestInput): Observable<OrderWorkflowDto>;
  /** POST /tailor/orders/{id}/partner-request/cancel — while the company has not answered */
  public abstract cancelPartnerRequest(id: string): Observable<OrderWorkflowDto>;
  /** POST /tailor/orders/{id}/remeasurements/{requestId}/accept */
  public abstract acceptRemeasurement(id: string, requestId: string): Observable<OrderWorkflowDto>;
  /** POST /tailor/orders/{id}/measurements/{recordId}/approve — only the order's tailor; the latest version waiting for approval */
  public abstract approveMeasurement(id: string, recordId: string): Observable<OrderWorkflowDto>;
  /** POST /tailor/orders/{id}/measurements/{recordId}/correction — back to the collector for a new version */
  public abstract requestMeasurementCorrection(id: string, recordId: string, request: RequestCorrectionRequest): Observable<OrderWorkflowDto>;
  /** GET /tailor/orders/{id}/self-measurement — the tailor's own job (method `tailor_self`) */
  public abstract getSelfMeasurementJob(id: string): Observable<StaffAssignmentDto>;
  /** PUT …/self-measurement/items/{itemId}/measurements — save a draft */
  public abstract saveSelfDraft(id: string, itemId: string, request: SaveMeasurementsRequest): Observable<StaffAssignmentDto>;
  /** POST …/self-measurement/items/{itemId}/measurements/submit — a new version for the customer */
  public abstract submitSelfMeasurements(id: string, itemId: string, request: SaveMeasurementsRequest): Observable<StaffAssignmentDto>;

  /** GET /tailor/earnings/summary */
  public abstract getEarningsSummary(): Observable<EarningsSummaryDto>;
  /** GET /tailor/earnings/transactions */
  public abstract listTransactions(query: TransactionQuery): Observable<Page<EarningTransactionDto>>;

  /** GET /tailor/notifications */
  public abstract listNotifications(query: PageQuery): Observable<Page<TailorNotificationDto>>;
  /** POST /tailor/notifications/read → number of notifications marked */
  public abstract markNotificationsRead(ids: readonly string[]): Observable<{ updated: number }>;
}
