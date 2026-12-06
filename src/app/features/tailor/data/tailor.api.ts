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
  AssignStaffRequest,
  MeasurementStaffDto,
  OrderWorkflowDto,
  ScheduleVisitRequest,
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
  /** POST /tailor/orders/{id}/measurement-assignment — assign or reassign staff (409 unless accepted and not all approved) */
  public abstract assignMeasurementStaff(id: string, request: AssignStaffRequest): Observable<OrderWorkflowDto>;
  /** POST /tailor/orders/{id}/measurement-visits — schedule or reschedule the visit */
  public abstract scheduleMeasurementVisit(id: string, request: ScheduleVisitRequest): Observable<OrderWorkflowDto>;

  /** GET /tailor/earnings/summary */
  public abstract getEarningsSummary(): Observable<EarningsSummaryDto>;
  /** GET /tailor/earnings/transactions */
  public abstract listTransactions(query: TransactionQuery): Observable<Page<EarningTransactionDto>>;

  /** GET /tailor/notifications */
  public abstract listNotifications(query: PageQuery): Observable<Page<TailorNotificationDto>>;
  /** POST /tailor/notifications/read → number of notifications marked */
  public abstract markNotificationsRead(ids: readonly string[]): Observable<{ updated: number }>;
}
