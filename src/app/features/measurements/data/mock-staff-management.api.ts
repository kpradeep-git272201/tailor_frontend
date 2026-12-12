import { Injectable, inject } from '@angular/core';
import { Observable, combineLatest, switchMap } from 'rxjs';
import { MockApi } from '../../../core/mock/mock-api.service';
import { MockDataService } from '../../../core/mock/mock-data.service';
import { ApiResponse } from '../../../core/api/api.models';
import { AuthMockData, EmployerType } from '../../../core/auth/auth.models';
import { readMockSession } from '../../../core/mock/mock-session';
import { userIdForMobile } from '../../../core/auth/data/mock-user-directory';
import { newUuid } from '../../../shared/utils/id.utils';
import { MockTailorApi } from '../../tailor/data/mock-tailor.api';
import { TailorOrderDto } from '../../tailor/models/tailor-portal.models';
import { MeasurementStaffDto, StaffInput, StaffJobDto, StaffMemberDetailDto, StaffMemberSummaryDto } from '../models/measurement-workflow.models';
import { openVisit } from '../utils/measurement-workflow.utils';
import { cleanStaffInput, isOpenJob, localMobile, staffInputErrors } from '../utils/staff-management.utils';
import { MeasurementSnapshot, MockMeasurementStore } from './mock-measurement.store';
import { MockEmployer, isEmployer, resolveEmployer } from './mock-employer';
import type { StaffManagementApi } from './staff-management.api';

const COUNTRY_CODE = '+91';

interface Ctx {
  employer: MockEmployer;
  snap: MeasurementSnapshot;
  orders: TailorOrderDto[];
  accounts: AuthMockData['accounts'];
  now: Date;
}

/**
 * StaffManagementApi simulated on this device. Enforced like the server:
 * - the employer comes from the session (tailor account / partner company admin);
 * - role MEASUREMENT_STAFF, employerType and employerId are set here, never taken from the input;
 * - only the employer's own staff are visible (404 otherwise);
 * - a mobile number belongs to one staff record; it cannot be changed later;
 * - staff with open jobs cannot be deactivated (409).
 * A new staff member can log in at once with the invited mobile number (MockUserDirectory).
 */
@Injectable({
  providedIn: 'root',
})
export class MockStaffManagementApi implements StaffManagementApi {
  private readonly mock = inject(MockApi);
  private readonly mockData = inject(MockDataService);
  private readonly store = inject(MockMeasurementStore);
  private readonly tailorApi = inject(MockTailorApi);

  public list(scope: EmployerType): Observable<StaffMemberSummaryDto[]> {
    return this.mock.sendData(() =>
      this.guard(scope, (ctx) =>
        this.mock.ok(
          this.mine(ctx)
            .map((s) => this.summary(s, ctx))
            .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name))
        )
      )
    );
  }

  public get(scope: EmployerType, id: string): Observable<StaffMemberDetailDto> {
    return this.mock.sendData(() =>
      this.guard(scope, (ctx) => {
        const staff = this.mine(ctx).find((s) => s.id === id);
        if (!staff) return this.mock.error(404, 'This staff member was not found.');
        const jobs: StaffJobDto[] = ctx.snap.assignments
          .filter((a) => a.staffId === staff.id)
          .map((a) => {
            const order = ctx.orders.find((o) => o.id === a.tailorOrderId);
            const visit = openVisit(a) ?? a.visits.at(-1) ?? null;
            return {
              assignmentId: a.id,
              tailorOrderId: a.tailorOrderId,
              orderNumber: a.orderNumber,
              tailorName: this.store.tailorName(ctx.snap, a.tailorId),
              customerName: order?.customer.name ?? 'Customer',
              status: a.status,
              visitAt: visit?.scheduledAt ?? null,
              assignedAt: a.assignedAt,
              completedAt: a.status === 'completed' ? (a.visits.at(-1)?.completedAt ?? a.updatedAt) : null,
            };
          })
          .sort((a, b) => b.assignedAt.localeCompare(a.assignedAt));
        return this.mock.ok({ staff: this.summary(staff, ctx), jobs });
      })
    );
  }

  public create(scope: EmployerType, input: StaffInput): Observable<MeasurementStaffDto> {
    return this.mock.sendData(() =>
      this.guard(scope, (ctx) => {
        const errors = staffInputErrors(input, ctx.snap.staff, null, COUNTRY_CODE);
        if (errors.length) return this.mock.invalid(errors);
        const v = cleanStaffInput(input);
        const at = ctx.now.toISOString();
        const staff: MeasurementStaffDto = {
          id: `staff_${newUuid().slice(0, 8)}`,
          role: 'staff',
          employerType: ctx.employer.type,
          employerId: ctx.employer.id,
          userId: userIdForMobile({ accounts: ctx.accounts, staff: ctx.snap.staff }, COUNTRY_CODE, v.mobileNumber),
          name: v.name,
          phoneNumber: `${COUNTRY_CODE}${v.mobileNumber}`,
          email: v.email,
          isActive: v.isActive,
          createdAt: at,
          updatedAt: at,
        };
        return this.mock.ok(this.store.saveStaff(staff), `${staff.name} can now log in with ${COUNTRY_CODE} ${v.mobileNumber}.`, 201);
      })
    );
  }

  public update(scope: EmployerType, id: string, input: StaffInput): Observable<MeasurementStaffDto> {
    return this.mock.sendData(() =>
      this.guard(scope, (ctx) => {
        const staff = this.mine(ctx).find((s) => s.id === id);
        if (!staff) return this.mock.error(404, 'This staff member was not found.');
        const v = cleanStaffInput(input);
        const errors = staffInputErrors(input, ctx.snap.staff, staff.id, COUNTRY_CODE);
        if (v.mobileNumber !== localMobile(staff.phoneNumber)) {
          errors.push({ field: 'mobileNumber', message: 'The mobile number cannot be changed. Invite a new staff member instead.' });
        }
        if (errors.length) return this.mock.invalid(errors);
        if (!v.isActive && staff.isActive && this.openJobs(staff, ctx) > 0) return this.mock.error(409, 'Reassign this staff member’s open jobs before deactivating them.');
        const saved = this.store.saveStaff({ ...staff, name: v.name, email: v.email, isActive: v.isActive, updatedAt: ctx.now.toISOString() });
        return this.mock.ok(saved, 'Staff details saved.');
      })
    );
  }

  public setActive(scope: EmployerType, id: string, isActive: boolean): Observable<MeasurementStaffDto> {
    return this.mock.sendData(() =>
      this.guard(scope, (ctx) => {
        const staff = this.mine(ctx).find((s) => s.id === id);
        if (!staff) return this.mock.error(404, 'This staff member was not found.');
        if (!isActive && this.openJobs(staff, ctx) > 0) return this.mock.error(409, 'Reassign this staff member’s open jobs before deactivating them.');
        const saved = this.store.saveStaff({ ...staff, isActive, updatedAt: ctx.now.toISOString() });
        return this.mock.ok(saved, isActive ? `${staff.name} is active again and can log in.` : `${staff.name} is deactivated and can no longer log in as staff.`);
      })
    );
  }

  /* -------------------------------------------------------------- Helpers */

  private mine(ctx: Ctx): MeasurementStaffDto[] {
    return ctx.snap.staff.filter((s) => s.employerType === ctx.employer.type && s.employerId === ctx.employer.id);
  }

  private openJobs(staff: MeasurementStaffDto, ctx: Ctx): number {
    return ctx.snap.assignments.filter((a) => a.staffId === staff.id && isOpenJob(a)).length;
  }

  private summary(staff: MeasurementStaffDto, ctx: Ctx): StaffMemberSummaryDto {
    const jobs = ctx.snap.assignments.filter((a) => a.staffId === staff.id);
    return { ...staff, openJobs: jobs.filter(isOpenJob).length, completedJobs: jobs.filter((a) => a.status === 'completed').length };
  }

  private guard<T>(scope: EmployerType, handler: (ctx: Ctx) => Observable<ApiResponse<T>> | ApiResponse<T>): Observable<ApiResponse<T>> {
    const session = readMockSession();
    return this.store.snapshot().pipe(
      switchMap((snap) =>
        this.mock.with(resolveEmployer(this.mock, session, scope, snap.tailorNames), (employer) => {
          if (!isEmployer(employer)) return this.mock.error(employer.error, employer.message);
          return this.mock.with(
            combineLatest([this.tailorApi.allOrders(), this.mockData.load<AuthMockData | null>('auth/login.json', null)]),
            ([orders, config]) => handler({ employer, snap, orders, accounts: config?.accounts ?? [], now: new Date() })
          );
        })
      )
    );
  }
}
