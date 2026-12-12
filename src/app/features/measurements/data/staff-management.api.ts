import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_CONFIG } from '../../../core/api/api.config';
import { ApiClient } from '../../../core/api/api-client.service';
import { API_ENDPOINTS } from '../../../core/api/api-endpoints';
import { EmployerType } from '../../../core/auth/auth.models';
import { MeasurementStaffDto, StaffInput, StaffMemberDetailDto, StaffMemberSummaryDto } from '../models/measurement-workflow.models';
import { MockStaffManagementApi } from './mock-staff-management.api';

/**
 * Staff management of the signed-in employer — a tailor (/tailor/staff/members…) or a
 * partner company (/partner/staff/members…). `scope` only picks the endpoint family: the
 * server takes the employer from the token, sets role MEASUREMENT_STAFF, employerType and
 * employerId itself, and rejects anyone else's staff (404).
 * Errors with ApiError (401, 403 wrong role, 404 not your staff, 409 open jobs, 422 validation).
 */
@Injectable({
  providedIn: 'root',
  useFactory: () => (inject(API_CONFIG).dataSource === 'http' ? inject(HttpStaffManagementApi) : inject(MockStaffManagementApi)),
})
export abstract class StaffManagementApi {
  /** GET /{scope}/staff/members — every staff member (active and inactive) with job counts */
  public abstract list(scope: EmployerType): Observable<StaffMemberSummaryDto[]>;
  /** GET /{scope}/staff/members/{id} — with assigned, completed and past jobs */
  public abstract get(scope: EmployerType, id: string): Observable<StaffMemberDetailDto>;
  /** POST /{scope}/staff/members — invite: the staff member logs in with this mobile number + OTP */
  public abstract create(scope: EmployerType, input: StaffInput): Observable<MeasurementStaffDto>;
  /** PATCH /{scope}/staff/members/{id} — name, email (the mobile number is fixed) */
  public abstract update(scope: EmployerType, id: string, input: StaffInput): Observable<MeasurementStaffDto>;
  /** PUT /{scope}/staff/members/{id}/status — 409 when deactivating someone with open jobs */
  public abstract setActive(scope: EmployerType, id: string, isActive: boolean): Observable<MeasurementStaffDto>;
}

@Injectable({
  providedIn: 'root',
})
export class HttpStaffManagementApi implements StaffManagementApi {
  private readonly api = inject(ApiClient);
  private readonly e = API_ENDPOINTS.staffManagement;

  public list(scope: EmployerType): Observable<StaffMemberSummaryDto[]> {
    return this.api.get(this.e.list(scope));
  }
  public get(scope: EmployerType, id: string): Observable<StaffMemberDetailDto> {
    return this.api.get(this.e.member(scope, id));
  }
  public create(scope: EmployerType, input: StaffInput): Observable<MeasurementStaffDto> {
    return this.api.post(this.e.list(scope), input);
  }
  public update(scope: EmployerType, id: string, input: StaffInput): Observable<MeasurementStaffDto> {
    return this.api.patch(this.e.member(scope, id), input);
  }
  public setActive(scope: EmployerType, id: string, isActive: boolean): Observable<MeasurementStaffDto> {
    return this.api.put(this.e.status(scope, id), { isActive });
  }
}
