import { Injectable, inject } from '@angular/core';
import { Observable, Subject, tap } from 'rxjs';
import { EmployerType } from '../../../core/auth/auth.models';
import { StaffManagementApi } from '../data/staff-management.api';
import { MeasurementStaffDto, StaffInput, StaffMemberDetailDto, StaffMemberSummaryDto } from '../models/measurement-workflow.models';

/**
 * StaffManagementService — Staff Management of a tailor or a partner company (one set of
 * screens, `scope` from the route). Every change emits on `changes$` so open pages reload.
 */
@Injectable({
  providedIn: 'root',
})
export class StaffManagementService {
  private readonly api = inject(StaffManagementApi);
  private readonly changed$ = new Subject<void>();

  public readonly changes$ = this.changed$.asObservable();

  public list(scope: EmployerType): Observable<StaffMemberSummaryDto[]> {
    return this.api.list(scope);
  }

  public get(scope: EmployerType, id: string): Observable<StaffMemberDetailDto> {
    return this.api.get(scope, id);
  }

  public create(scope: EmployerType, input: StaffInput): Observable<MeasurementStaffDto> {
    return this.api.create(scope, input).pipe(tap(() => this.changed$.next()));
  }

  public update(scope: EmployerType, id: string, input: StaffInput): Observable<MeasurementStaffDto> {
    return this.api.update(scope, id, input).pipe(tap(() => this.changed$.next()));
  }

  public setActive(scope: EmployerType, id: string, isActive: boolean): Observable<MeasurementStaffDto> {
    return this.api.setActive(scope, id, isActive).pipe(tap(() => this.changed$.next()));
  }
}
