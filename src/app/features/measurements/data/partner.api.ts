import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_CONFIG } from '../../../core/api/api.config';
import { ApiClient } from '../../../core/api/api-client.service';
import { API_ENDPOINTS } from '../../../core/api/api-endpoints';
import {
  AssignPartnerStaffInput,
  DeclinePartnerRequestInput,
  MeasurementStaffDto,
  PartnerCompanyDto,
  PartnerDashboardDto,
  PartnerJobDto,
} from '../models/measurement-workflow.models';
import { MockPartnerApi } from './mock-partner.api';

/**
 * Third-party measurement company (THIRD_PARTY_COMPANY admin) — /api/v1/partner/*.
 * The company only ever sees the requests tailors sent to it, and of an order only what a
 * measurement visit needs (no prices). Its staff are managed with StaffManagementApi (scope
 * `partner`). Errors with ApiError (401, 403, 404 not yours, 409 wrong state, 422 validation).
 */
@Injectable({
  providedIn: 'root',
  useFactory: () => (inject(API_CONFIG).dataSource === 'http' ? inject(HttpPartnerApi) : inject(MockPartnerApi)),
})
export abstract class PartnerApi {
  /** GET /partner/dashboard */
  public abstract getDashboard(): Observable<PartnerDashboardDto>;
  /** GET /partner/company */
  public abstract getCompany(): Observable<PartnerCompanyDto>;
  /** GET /partner/requests — every request sent to the company, with its job (newest first) */
  public abstract listJobs(): Observable<PartnerJobDto[]>;
  /** GET /partner/staff — the company's active staff (to assign) */
  public abstract listActiveStaff(): Observable<MeasurementStaffDto[]>;
  /** POST /partner/requests/{id}/accept */
  public abstract accept(id: string): Observable<PartnerJobDto>;
  /** POST /partner/requests/{id}/decline */
  public abstract decline(id: string, input: DeclinePartnerRequestInput): Observable<PartnerJobDto>;
  /** POST /partner/requests/{id}/assign — assign (or reassign) a company staff member, optionally with the visit */
  public abstract assignStaff(id: string, input: AssignPartnerStaffInput): Observable<PartnerJobDto>;
}

@Injectable({
  providedIn: 'root',
})
export class HttpPartnerApi implements PartnerApi {
  private readonly api = inject(ApiClient);
  private readonly e = API_ENDPOINTS.partner;

  public getDashboard(): Observable<PartnerDashboardDto> {
    return this.api.get(this.e.dashboard);
  }
  public getCompany(): Observable<PartnerCompanyDto> {
    return this.api.get(this.e.company);
  }
  public listJobs(): Observable<PartnerJobDto[]> {
    return this.api.get(this.e.requests);
  }
  public listActiveStaff(): Observable<MeasurementStaffDto[]> {
    return this.api.get(this.e.staff);
  }
  public accept(id: string): Observable<PartnerJobDto> {
    return this.api.post(this.e.accept(id));
  }
  public decline(id: string, input: DeclinePartnerRequestInput): Observable<PartnerJobDto> {
    return this.api.post(this.e.decline(id), input);
  }
  public assignStaff(id: string, input: AssignPartnerStaffInput): Observable<PartnerJobDto> {
    return this.api.post(this.e.assign(id), input);
  }
}
