import { Injectable, inject } from '@angular/core';
import { Observable, combineLatest, map, switchMap } from 'rxjs';
import { MockApi } from '../../../core/mock/mock-api.service';
import { ApiResponse } from '../../../core/api/api.models';
import { readMockSession } from '../../../core/mock/mock-session';
import { MockTailorApi } from '../../tailor/data/mock-tailor.api';
import { TailorOrderDto } from '../../tailor/models/tailor-portal.models';
import {
  AssignPartnerStaffInput,
  DeclinePartnerRequestInput,
  MeasurementAssignmentDto,
  MeasurementStaffDto,
  PartnerCompanyDto,
  PartnerDashboardDto,
  PartnerJobDto,
  PartnerRequestDto,
} from '../models/measurement-workflow.models';
import { MEASURING_ORDER_STATUSES, NOTE_MAX, openVisit, versionsOf, visitErrors, withVisit } from '../utils/measurement-workflow.utils';
import { declineErrors } from '../utils/staff-management.utils';
import { MeasurementActor, MeasurementSnapshot, MockMeasurementStore } from './mock-measurement.store';
import { MockEmployer, isEmployer, resolveEmployer } from './mock-employer';
import type { PartnerApi } from './partner.api';

interface Ctx {
  employer: MockEmployer;
  company: PartnerCompanyDto;
  snap: MeasurementSnapshot;
  orders: TailorOrderDto[];
  now: Date;
}

/**
 * PartnerApi simulated on this device. Enforced like the server: THIRD_PARTY_COMPANY role,
 * admin of an active company; only requests sent to this company (404 otherwise); only the
 * company's own active staff can be assigned; the original tailor stays the owner of the order.
 */
@Injectable({
  providedIn: 'root',
})
export class MockPartnerApi implements PartnerApi {
  private readonly mock = inject(MockApi);
  private readonly store = inject(MockMeasurementStore);
  private readonly tailorApi = inject(MockTailorApi);

  public getDashboard(): Observable<PartnerDashboardDto> {
    return this.mock.sendData(() =>
      this.guard((ctx) => {
        const mine = this.requests(ctx);
        return this.mock.ok({
          company: ctx.company,
          incoming: mine.filter((r) => r.status === 'requested').length,
          active: mine.filter((r) => r.status === 'accepted').length,
          completed: mine.filter((r) => r.status === 'completed').length,
          activeStaff: this.staff(ctx).filter((s) => s.isActive).length,
        });
      })
    );
  }

  public getCompany(): Observable<PartnerCompanyDto> {
    return this.mock.sendData(() => this.guard((ctx) => this.mock.ok(ctx.company)));
  }

  public listJobs(): Observable<PartnerJobDto[]> {
    return this.mock.sendData(() => this.guard((ctx) => this.mock.ok(this.requests(ctx).map((r) => this.job(r, ctx)))));
  }

  public listActiveStaff(): Observable<MeasurementStaffDto[]> {
    return this.mock.sendData(() => this.guard((ctx) => this.mock.ok(this.staff(ctx).filter((s) => s.isActive).sort((a, b) => a.name.localeCompare(b.name)))));
  }

  public accept(id: string): Observable<PartnerJobDto> {
    return this.mock.sendData(() =>
      this.withRequest(id, (r, order, ctx) => {
        if (r.status !== 'requested') return this.mock.error(409, 'This request was already answered.');
        if (!this.stillNeeded(order, ctx)) return this.mock.error(409, 'This order no longer needs measurements.');
        const at = ctx.now.toISOString();
        const saved = this.store.savePartnerRequest({ ...r, status: 'accepted', respondedAt: at, updatedAt: at });
        this.store.log(order.id, null, 'partner_accepted', this.actor(ctx), ctx.company.name, at);
        this.store.notify('partner_request_accepted', order, this.store.tailorRecipients(ctx.snap, order.tailorId), ctx.company.name, at);
        return this.after(saved.id, ctx, 'Request accepted. Assign one of your staff next.');
      })
    );
  }

  public decline(id: string, input: DeclinePartnerRequestInput): Observable<PartnerJobDto> {
    return this.mock.sendData(() =>
      this.withRequest(id, (r, order, ctx) => {
        if (r.status !== 'requested') return this.mock.error(409, 'This request was already answered.');
        const errors = declineErrors(input.reason);
        if (errors.length) return this.mock.invalid(errors);
        const at = ctx.now.toISOString();
        const saved = this.store.savePartnerRequest({ ...r, status: 'declined', declineReason: input.reason.trim(), respondedAt: at, updatedAt: at });
        this.store.log(order.id, null, 'partner_declined', this.actor(ctx), input.reason.trim(), at);
        this.store.notify('partner_request_declined', order, this.store.tailorRecipients(ctx.snap, order.tailorId), ctx.company.name, at);
        return this.after(saved.id, ctx, 'Request declined. The tailor has been told.');
      })
    );
  }

  /** Creates the job for a company staff member (replacing the tailor's own open job, if any). */
  public assignStaff(id: string, input: AssignPartnerStaffInput): Observable<PartnerJobDto> {
    return this.mock.sendData(() =>
      this.withRequest(id, (r, order, ctx) => {
        if (r.status !== 'accepted') return this.mock.error(409, r.status === 'requested' ? 'Accept the request first.' : 'This request is closed.');
        if (!this.stillNeeded(order, ctx)) return this.mock.error(409, 'This order no longer needs measurements.');
        const staff = this.staff(ctx).find((s) => s.id === input.staffId && s.isActive);
        const errors = staff ? [] : [{ field: 'staffId', message: 'Choose one of your staff' }];
        if (input.visitAt) errors.push(...visitErrors(input.visitAt, ctx.now, order.dueDate, input.note));
        else if ((input.note ?? '').length > NOTE_MAX) errors.push({ field: 'note', message: `Use up to ${NOTE_MAX} characters` });
        if (errors.length || !staff) return this.mock.invalid(errors);
        const at = ctx.now.toISOString();
        const current = this.store.assignmentOf(ctx.snap, order.id);
        if (current && current.partnerRequestId !== r.id) {
          if (openVisit(current)?.status === 'in_progress') return this.mock.error(409, 'The tailor’s visit is in progress.');
          this.store.saveAssignment({ ...current, status: 'cancelled', updatedAt: at });
        }
        const mine = current && current.partnerRequestId === r.id ? current : null;
        const collector = { staffId: staff.id, staffName: staff.name, staffPhone: staff.phoneNumber, collectorUserId: staff.userId };
        let job: MeasurementAssignmentDto = mine
          ? { ...mine, ...collector, assignedAt: mine.staffId === staff.id ? mine.assignedAt : at, instructions: input.note?.trim() || mine.instructions, updatedAt: at }
          : {
              id: `masg_${order.id.replace(/^tord_/, '')}_p${ctx.snap.assignments.filter((a) => a.tailorOrderId === order.id).length + 1}`,
              tailorOrderId: order.id,
              orderId: order.orderId,
              orderNumber: order.orderNumber,
              tailorId: order.tailorId,
              method: 'partner',
              employerType: 'partner',
              employerId: ctx.company.id,
              partnerCompanyId: ctx.company.id,
              partnerName: ctx.company.name,
              partnerRequestId: r.id,
              ...collector,
              instructions: input.note?.trim() || r.note,
              status: 'assigned',
              visits: [],
              assignedAt: at,
              createdAt: at,
              updatedAt: at,
            };
        if (input.visitAt) job = withVisit(job, ctx.snap.records, input.visitAt, input.note, 'staff', at);
        this.store.saveAssignment(job);
        this.store.savePartnerRequest({ ...r, assignmentId: job.id, updatedAt: at });
        const actor = this.actor(ctx);
        this.store.log(order.id, null, 'collector_assigned', actor, `${staff.name} (${ctx.company.name})`, at);
        this.store.notify('job_assigned', order, this.store.collectorRecipients(job), ctx.company.name, at);
        this.store.notify('partner_staff_assigned', order, this.store.tailorRecipients(ctx.snap, order.tailorId), `${staff.name} (${ctx.company.name})`, at);
        if (input.visitAt) this.store.visitScheduled(ctx.snap, order, job, actor, at);
        return this.after(r.id, ctx, `${staff.name} will take the measurements.`);
      })
    );
  }

  /* -------------------------------------------------------------- Helpers */

  private requests(ctx: Ctx): PartnerRequestDto[] {
    return ctx.snap.partnerRequests.filter((r) => r.partnerCompanyId === ctx.company.id).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
  }

  private staff(ctx: Ctx): MeasurementStaffDto[] {
    return ctx.snap.staff.filter((s) => s.employerType === 'partner' && s.employerId === ctx.company.id);
  }

  private job(r: PartnerRequestDto, ctx: Ctx): PartnerJobDto {
    const assignment = r.assignmentId ? (ctx.snap.assignments.find((a) => a.id === r.assignmentId) ?? null) : null;
    const order = ctx.orders.find((o) => o.id === r.tailorOrderId);
    const items = order?.items ?? [];
    const submittedItems = items.filter((i) => {
      const latest = versionsOf(ctx.snap.records, r.tailorOrderId, i.id).versions.at(-1);
      return !!latest && latest.method === 'partner' && latest.collectedBy.employerId === ctx.company.id;
    }).length;
    return { request: r, assignment, submittedItems, totalItems: items.length || r.itemCount };
  }

  /** The order is accepted and some item is not approved. */
  private stillNeeded(order: TailorOrderDto, ctx: Ctx): boolean {
    return MEASURING_ORDER_STATUSES.includes(order.status) && !this.store.workflow(order, ctx.snap, null, false).canStartStitching;
  }

  private actor(ctx: Ctx): MeasurementActor {
    return { userId: ctx.employer.session.user.id, role: 'partner', name: ctx.employer.session.user.name };
  }

  private after(id: string, ctx: Ctx, message: string): Observable<ApiResponse<PartnerJobDto>> {
    return combineLatest([this.store.snapshot(), this.tailorApi.allOrders()]).pipe(
      map(([snap, orders]) => {
        const next = { ...ctx, snap, orders };
        return this.mock.ok(this.job(snap.partnerRequests.find((r) => r.id === id)!, next), message);
      })
    );
  }

  private withRequest<T>(
    id: string,
    fn: (r: PartnerRequestDto, order: TailorOrderDto, ctx: Ctx) => Observable<ApiResponse<T>> | ApiResponse<T>
  ): Observable<ApiResponse<T>> {
    return this.guard((ctx) => {
      const r = this.requests(ctx).find((x) => x.id === id);
      const order = r ? ctx.orders.find((o) => o.id === r.tailorOrderId) : undefined;
      return r && order ? fn(r, order, ctx) : this.mock.error(404, 'This request was not found.');
    });
  }

  private guard<T>(handler: (ctx: Ctx) => Observable<ApiResponse<T>> | ApiResponse<T>): Observable<ApiResponse<T>> {
    const session = readMockSession();
    return this.store.snapshot().pipe(
      switchMap((snap) =>
        this.mock.with(resolveEmployer(this.mock, session, 'partner'), (employer) => {
          if (!isEmployer(employer)) return this.mock.error(employer.error, employer.message);
          const company = snap.partners.find((p) => p.id === employer.id)!;
          return this.mock.with(this.tailorApi.allOrders(), (orders) => handler({ employer, company, snap, orders, now: new Date() }));
        })
      )
    );
  }
}
