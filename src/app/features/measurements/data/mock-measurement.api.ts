import { Injectable, inject } from '@angular/core';
import { Observable, combineLatest, map } from 'rxjs';
import { MockApi } from '../../../core/mock/mock-api.service';
import { ApiResponse } from '../../../core/api/api.models';
import { AuthSession } from '../../../core/auth/auth.models';
import { MeasurementProfile } from '../../customer/models/account.models';
import { cleanMeasurementValues } from '../../customer/utils/account.utils';
import { TailorLookupsDto, TailorOrderDto } from '../../tailor/models/tailor-portal.models';
import { MockTailorApi } from '../../tailor/data/mock-tailor.api';
import { isArray, readStore } from '../../../shared/utils/local-store.utils';
import {
  ChooseMethodRequest,
  MeasurementAssignmentDto,
  MeasurementStaffDto,
  OrderMeasurementRecordDto,
  OrderWorkflowDto,
  RequestCorrectionRequest,
  SaveMeasurementsRequest,
  ScheduleVisitRequest,
  StaffAssignmentDto,
} from '../models/measurement-workflow.models';
import {
  METHOD_ORDER_STATUSES,
  MEASURING_ORDER_STATUSES,
  cleanChoices,
  compatibleProfiles,
  correctionErrors,
  currentTemplate,
  openVisit,
  recordInputErrors,
  templateForRecord,
  templateIdOf,
  templateVersionOf,
  versionsOf,
  visitErrors,
  withVisit,
} from '../utils/measurement-workflow.utils';
import { MeasurementSnapshot, MockMeasurementStore } from './mock-measurement.store';
import type { MeasurementApi } from './measurement.api';

const SESSION_KEY = 'tailor_app_session';
/** The customer's saved measurement sets (My Measurements) — the mock /me/measurements table. */
const SAVED_KEY = 'tailor_app_measurements';

interface CustomerCtx {
  session: AuthSession;
  now: Date;
  snap: MeasurementSnapshot;
  orders: TailorOrderDto[];
  lookups: TailorLookupsDto;
}

interface StaffCtx extends CustomerCtx {
  staff: MeasurementStaffDto;
}

/**
 * MeasurementApi simulated on this device. Reads the tailor orders through
 * MockTailorApi (so customer, tailor and staff see the same orders) and the
 * measurement tables through MockMeasurementStore.
 *
 * Rules enforced like the server:
 * - customer: signed in as customer, only orders they placed (404 otherwise);
 * - staff: role `staff`, a staff record linked to the user, only their own assignments;
 * - versions are never overwritten: every submission is a new version; approving or
 *   asking for a correction only records the customer's decision on that version.
 */
@Injectable({
  providedIn: 'root',
})
export class MockMeasurementApi implements MeasurementApi {
  private readonly mock = inject(MockApi);
  private readonly store = inject(MockMeasurementStore);
  private readonly tailorApi = inject(MockTailorApi);

  /* ------------------------------------------------------------ Customer */

  public listOrderWorkflows(): Observable<OrderWorkflowDto[]> {
    return this.mock.sendData(() =>
      this.asCustomer((ctx) =>
        this.mock.ok(
          ctx.orders
            .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))
            .map((o) => this.store.workflow(o, ctx.snap, ctx.lookups, false))
        )
      )
    );
  }

  public getOrderWorkflow(tailorOrderId: string): Observable<OrderWorkflowDto> {
    return this.mock.sendData(() => this.asCustomer((ctx) => this.withCustomerOrder(ctx, tailorOrderId, (order) => this.mock.ok(this.store.workflow(order, ctx.snap, ctx.lookups, false)))));
  }

  public chooseMethod(tailorOrderId: string, itemId: string, request: ChooseMethodRequest): Observable<OrderWorkflowDto> {
    return this.mock.sendData(() =>
      this.asCustomer((ctx) =>
        this.withCustomerOrder(ctx, tailorOrderId, (order) => {
          const item = order.items.find((i) => i.id === itemId);
          if (!item) return this.mock.error(404, 'This item was not found.');
          if (!METHOD_ORDER_STATUSES.includes(order.status)) return this.mock.error(409, 'Measurements can no longer be changed for this order.');
          const { versions, draft } = versionsOf(ctx.snap.records, order.id, item.id);
          const latest = versions.at(-1) ?? null;
          if (latest?.status === 'approved') return this.mock.error(409, 'The measurements of this item are already approved.');
          if (latest?.status === 'approval_pending' || draft) return this.mock.error(409, 'Measurements are already being taken for this item.');
          if (request.method !== 'saved' && request.method !== 'visit') return this.mock.invalid([{ field: 'method', message: 'Choose how to provide measurements' }]);
          const at = ctx.now.toISOString();
          let message = 'Your tailor will send someone to take your measurements.';
          if (request.method === 'saved') {
            const template = currentTemplate(ctx.snap.templates, item.articleId);
            const saved = savedProfiles(ctx.session.user.id);
            const profile = compatibleProfiles(saved, template).find((p) => p.id === request.savedProfileId);
            if (!template || !profile) {
              return this.mock.invalid([{ field: 'savedProfileId', message: 'Choose saved measurements that have every field this article needs' }]);
            }
            this.store.saveRecord({
              id: `omsr_${shortId(order.id)}_${item.id}_v${versions.length + 1}`,
              tailorOrderId: order.id,
              orderId: order.orderId,
              orderNumber: order.orderNumber,
              orderItemId: item.id,
              articleId: item.articleId,
              articleName: item.articleName,
              templateId: templateIdOf(template),
              templateVersion: templateVersionOf(template),
              version: versions.length + 1,
              status: 'approved',
              source: 'saved_profile',
              collectedBy: { staffId: null, name: ctx.session.user.name, role: 'customer' },
              savedProfileId: profile.id,
              unit: profile.unit,
              // A copy: the saved set itself is never changed.
              values: cleanMeasurementValues(template, profile.values),
              choices: {},
              notes: profile.notes ?? '',
              submittedAt: at,
              customerApproval: { status: 'approved', at, reason: null, requestedValues: null },
              createdAt: at,
              updatedAt: at,
            });
            message = `Your saved measurements "${profile.name}" will be used.`;
          }
          this.store.saveChoice({ id: `${order.id}:${item.id}`, tailorOrderId: order.id, orderItemId: item.id, method: request.method, chosenAt: at });
          return this.customerWorkflow(order, ctx.lookups, message);
        })
      )
    );
  }

  public approveRecord(recordId: string): Observable<OrderWorkflowDto> {
    return this.mock.sendData(() =>
      this.asCustomer((ctx) =>
        this.withCustomerRecord(ctx, recordId, (order, record) => {
          const at = ctx.now.toISOString();
          this.store.saveRecord({ ...record, status: 'approved', customerApproval: { status: 'approved', at, reason: null, requestedValues: null }, updatedAt: at });
          return this.customerWorkflow(order, ctx.lookups, `Measurements approved (version ${record.version}).`);
        })
      )
    );
  }

  public requestCorrection(recordId: string, request: RequestCorrectionRequest): Observable<OrderWorkflowDto> {
    return this.mock.sendData(() =>
      this.asCustomer((ctx) =>
        this.withCustomerRecord(ctx, recordId, (order, record) => {
          const template = templateForRecord(ctx.snap.templates, record);
          const errors = correctionErrors(request, template, record.unit);
          if (errors.length) return this.mock.invalid(errors);
          const at = ctx.now.toISOString();
          const requested = request.requestedValues && Object.keys(request.requestedValues).length ? { ...request.requestedValues } : null;
          this.store.saveRecord({
            ...record,
            status: 'correction_requested',
            customerApproval: { status: 'correction_requested', at, reason: request.reason.trim(), requestedValues: requested },
            updatedAt: at,
          });
          return this.customerWorkflow(order, ctx.lookups, 'Correction requested. Your tailor will arrange new measurements.');
        })
      )
    );
  }

  /* --------------------------------------------------------------- Staff */

  public listStaffAssignments(): Observable<StaffAssignmentDto[]> {
    return this.mock.sendData(() =>
      this.asStaff((ctx) =>
        this.mock.ok(
          ctx.snap.assignments
            .filter((a) => a.staffId === ctx.staff.id && a.status !== 'cancelled')
            .map((a) => this.staffView(a, ctx, false))
            .filter((v): v is StaffAssignmentDto => !!v)
            .sort((a, b) => (openVisit(a.assignment)?.scheduledAt ?? '9').localeCompare(openVisit(b.assignment)?.scheduledAt ?? '9'))
        )
      )
    );
  }

  public getStaffAssignment(id: string): Observable<StaffAssignmentDto> {
    return this.mock.sendData(() => this.asStaff((ctx) => this.withAssignment(ctx, id, (a) => this.mock.ok(this.staffView(a, ctx, true)!))));
  }

  public scheduleVisit(id: string, request: ScheduleVisitRequest): Observable<StaffAssignmentDto> {
    return this.mock.sendData(() =>
      this.asStaff((ctx) =>
        this.withAssignment(ctx, id, (a, order) => {
          if (!MEASURING_ORDER_STATUSES.includes(order.status)) return this.mock.error(409, 'This order no longer needs measurements.');
          if (openVisit(a)?.status === 'in_progress') return this.mock.error(409, 'The visit has already started.');
          const errors = visitErrors(request.scheduledAt, ctx.now, order.dueDate, request.note);
          if (errors.length) return this.mock.invalid(errors);
          this.store.saveAssignment(withVisit(a, ctx.snap.records, request.scheduledAt, request.note, 'staff', ctx.now.toISOString()));
          return this.staffAfterWrite(id, ctx, 'Visit scheduled.');
        })
      )
    );
  }

  public confirmVisit(id: string): Observable<StaffAssignmentDto> {
    return this.mock.sendData(() =>
      this.asStaff((ctx) =>
        this.withAssignment(ctx, id, (a) => {
          const visit = openVisit(a);
          if (visit?.status !== 'scheduled') return this.mock.error(409, 'There is no scheduled visit to confirm.');
          const at = ctx.now.toISOString();
          this.store.saveAssignment(updateVisit(a, { ...visit, status: 'confirmed', confirmedAt: at }, a.status, at));
          return this.staffAfterWrite(id, ctx, 'Visit confirmed.');
        })
      )
    );
  }

  public startVisit(id: string): Observable<StaffAssignmentDto> {
    return this.mock.sendData(() =>
      this.asStaff((ctx) =>
        this.withAssignment(ctx, id, (a, order) => {
          const visit = openVisit(a);
          if (!MEASURING_ORDER_STATUSES.includes(order.status)) return this.mock.error(409, 'This order no longer needs measurements.');
          if (!visit || visit.status === 'in_progress') return this.mock.error(409, visit ? 'The visit has already started.' : 'Schedule the visit first.');
          const at = ctx.now.toISOString();
          this.store.saveAssignment(updateVisit(a, { ...visit, status: 'in_progress', startedAt: at, confirmedAt: visit.confirmedAt ?? at }, 'in_progress', at));
          return this.staffAfterWrite(id, ctx, 'Visit started.');
        })
      )
    );
  }

  public saveDraft(id: string, itemId: string, request: SaveMeasurementsRequest): Observable<StaffAssignmentDto> {
    return this.mock.sendData(() => this.asStaff((ctx) => this.withAssignment(ctx, id, (a, order) => this.writeRecord(ctx, a, order, itemId, request, false))));
  }

  public submitMeasurements(id: string, itemId: string, request: SaveMeasurementsRequest): Observable<StaffAssignmentDto> {
    return this.mock.sendData(() => this.asStaff((ctx) => this.withAssignment(ctx, id, (a, order) => this.writeRecord(ctx, a, order, itemId, request, true))));
  }

  /* -------------------------------------------------------------- Helpers */

  /** Saves the staff member's draft, or submits it as a new version for the customer. */
  private writeRecord(
    ctx: StaffCtx,
    a: MeasurementAssignmentDto,
    order: TailorOrderDto,
    itemId: string,
    request: SaveMeasurementsRequest,
    submit: boolean
  ): Observable<ApiResponse<StaffAssignmentDto>> {
    const item = order.items.find((i) => i.id === itemId);
    if (!item) return this.mock.error(404, 'This item was not found.');
    if (!MEASURING_ORDER_STATUSES.includes(order.status)) return this.mock.error(409, 'This order no longer needs measurements.');
    const { versions, draft } = versionsOf(ctx.snap.records, order.id, item.id);
    const latest = versions.at(-1) ?? null;
    if (latest?.status === 'approval_pending') return this.mock.error(409, 'The last measurements are waiting for the customer’s approval.');
    if (latest?.status === 'approved' && order.measurement.canStartStitching) return this.mock.error(409, 'All measurements are approved; stitching can start.');
    const template = draft ? templateForRecord(ctx.snap.templates, draft) : currentTemplate(ctx.snap.templates, item.articleId);
    if (!template) return this.mock.error(409, 'There is no measurement form for this article.');
    const checked = submit ? template : { ...template, fields: template.fields.map((f) => ({ ...f, required: false })) };
    const errors = recordInputErrors(checked, { ...request, notes: request.notes ?? '' });
    if (Object.keys(errors).length) return this.mock.invalid(Object.entries(errors).map(([field, message]) => ({ field, message })));
    const at = ctx.now.toISOString();
    const version = versions.length + 1;
    const record: OrderMeasurementRecordDto = {
      id: draft?.id ?? `omsr_${shortId(order.id)}_${item.id}_v${version}`,
      tailorOrderId: order.id,
      orderId: order.orderId,
      orderNumber: order.orderNumber,
      orderItemId: item.id,
      articleId: item.articleId,
      articleName: item.articleName,
      templateId: templateIdOf(template),
      templateVersion: templateVersionOf(template),
      version,
      status: submit ? 'approval_pending' : 'draft',
      source: 'staff_visit',
      collectedBy: { staffId: ctx.staff.id, name: ctx.staff.name, role: 'staff' },
      savedProfileId: null,
      unit: request.unit,
      values: cleanMeasurementValues(template, request.values),
      choices: cleanChoices(template, request.choices),
      notes: (request.notes ?? '').trim(),
      submittedAt: submit ? at : null,
      customerApproval: { status: 'pending', at: null, reason: null, requestedValues: null },
      createdAt: draft?.createdAt ?? at,
      updatedAt: at,
    };
    this.store.saveRecord(record);
    if (submit) this.completeVisitIfDone(a, order, record, ctx);
    return this.staffAfterWrite(a.id, ctx, submit ? `Version ${version} sent to the customer for approval.` : 'Draft saved.');
  }

  /** Once every item has a submitted version waiting for (or with) approval, the visit is complete. */
  private completeVisitIfDone(a: MeasurementAssignmentDto, order: TailorOrderDto, submitted: OrderMeasurementRecordDto, ctx: StaffCtx): void {
    const records = [...ctx.snap.records.filter((r) => r.id !== submitted.id), submitted];
    const done = order.items.every((i) => {
      const latest = versionsOf(records, order.id, i.id).versions.at(-1);
      return latest?.status === 'approval_pending' || latest?.status === 'approved';
    });
    const visit = openVisit(a);
    if (!done) return;
    const at = ctx.now.toISOString();
    this.store.saveAssignment(visit ? updateVisit(a, { ...visit, status: 'completed', completedAt: at, startedAt: visit.startedAt ?? at }, 'completed', at) : { ...a, status: 'completed', updatedAt: at });
  }

  private staffView(a: MeasurementAssignmentDto, ctx: StaffCtx, includeDrafts: boolean): StaffAssignmentDto | null {
    const order = ctx.orders.find((o) => o.id === a.tailorOrderId);
    if (!order) return null;
    const w = this.store.workflow(order, ctx.snap, ctx.lookups, includeDrafts);
    // Only what the visit needs: no prices, no other orders.
    return {
      assignment: a,
      customer: { name: order.customer.name, phoneNumber: order.customer.phoneNumber },
      address: order.deliveryAddress,
      dueDate: order.dueDate,
      orderStatus: order.status,
      items: w.items,
    };
  }

  private staffAfterWrite(id: string, ctx: StaffCtx, message: string): Observable<ApiResponse<StaffAssignmentDto>> {
    return combineLatest([this.store.snapshot(), this.tailorApi.allOrders()]).pipe(
      map(([snap, orders]) => {
        const next: StaffCtx = { ...ctx, snap, orders };
        const a = snap.assignments.find((x) => x.id === id)!;
        return this.mock.ok(this.staffView(a, next, true)!, message);
      })
    );
  }

  private customerWorkflow(order: TailorOrderDto, lookups: TailorLookupsDto, message: string): Observable<ApiResponse<OrderWorkflowDto>> {
    return combineLatest([this.store.snapshot(), this.tailorApi.allOrders()]).pipe(
      map(([snap, orders]) => this.mock.ok(this.store.workflow(orders.find((o) => o.id === order.id) ?? order, snap, lookups, false), message))
    );
  }

  /** 401 without a session; 403 unless acting as customer. `orders` holds only the customer's own. */
  private asCustomer<T>(handler: (ctx: CustomerCtx) => Observable<ApiResponse<T>> | ApiResponse<T>): Observable<ApiResponse<T>> {
    const session = readSession();
    if (!session) return this.mock.error(401);
    if ((session.activeRole ?? 'customer') !== 'customer') return this.mock.error(403, 'Switch to the customer role to see your orders.');
    return this.mock.with(this.context(session), (base) => handler({ ...base, orders: base.orders.filter((o) => !!o.customer.id && o.customer.id === session.user.id) }));
  }

  /** 401 without a session; 403 unless the user is measurement staff acting as staff. */
  private asStaff<T>(handler: (ctx: StaffCtx) => Observable<ApiResponse<T>> | ApiResponse<T>): Observable<ApiResponse<T>> {
    const session = readSession();
    if (!session) return this.mock.error(401);
    if (!(session.user.roles ?? []).includes('staff')) return this.mock.error(403, 'This account is not registered as measurement staff.');
    if (session.activeRole !== 'staff') return this.mock.error(403, 'Switch to the staff role to see your visits.');
    return this.mock.with(this.context(session), (base) => {
      const staff = base.snap.staff.find((s) => s.userId === session.user.id && s.isActive);
      return staff ? handler({ ...base, staff }) : this.mock.error(403, 'No staff profile is linked to this user.');
    });
  }

  private context(session: AuthSession): Observable<CustomerCtx> {
    return combineLatest([this.store.snapshot(), this.tailorApi.allOrders(), this.mock.fixture<TailorLookupsDto>('tailor/lookups.json')]).pipe(
      map(([snap, orders, lookups]) => ({ session, now: new Date(), snap, orders, lookups }))
    );
  }

  private withCustomerOrder<T>(ctx: CustomerCtx, id: string, fn: (order: TailorOrderDto) => Observable<ApiResponse<T>> | ApiResponse<T>): Observable<ApiResponse<T>> | ApiResponse<T> {
    const order = ctx.orders.find((o) => o.id === id);
    return order ? fn(order) : this.mock.error(404, 'This order was not found.');
  }

  /** The record must be the latest version of its item and waiting for approval. */
  private withCustomerRecord<T>(
    ctx: CustomerCtx,
    recordId: string,
    fn: (order: TailorOrderDto, record: OrderMeasurementRecordDto) => Observable<ApiResponse<T>> | ApiResponse<T>
  ): Observable<ApiResponse<T>> | ApiResponse<T> {
    const record = ctx.snap.records.find((r) => r.id === recordId && r.status !== 'draft');
    const order = record ? ctx.orders.find((o) => o.id === record.tailorOrderId) : undefined;
    if (!record || !order) return this.mock.error(404, 'These measurements were not found.');
    const latest = versionsOf(ctx.snap.records, order.id, record.orderItemId).versions.at(-1);
    if (latest?.id !== record.id) return this.mock.error(409, 'A newer version of these measurements exists.');
    if (record.status !== 'approval_pending') return this.mock.error(409, 'These measurements are not waiting for your approval.');
    if (!MEASURING_ORDER_STATUSES.includes(order.status)) return this.mock.error(409, 'Measurements can no longer be changed for this order.');
    return fn(order, record);
  }

  private withAssignment<T>(
    ctx: StaffCtx,
    id: string,
    fn: (a: MeasurementAssignmentDto, order: TailorOrderDto) => Observable<ApiResponse<T>> | ApiResponse<T>
  ): Observable<ApiResponse<T>> | ApiResponse<T> {
    const a = ctx.snap.assignments.find((x) => x.id === id && x.staffId === ctx.staff.id && x.status !== 'cancelled');
    const order = a ? ctx.orders.find((o) => o.id === a.tailorOrderId) : undefined;
    return a && order ? fn(a, order) : this.mock.error(404, 'This assignment was not found.');
  }
}

function updateVisit(a: MeasurementAssignmentDto, visit: MeasurementAssignmentDto['visits'][number], status: MeasurementAssignmentDto['status'], at: string): MeasurementAssignmentDto {
  return { ...a, status, visits: a.visits.map((v) => (v.id === visit.id ? visit : v)), updatedAt: at };
}

const shortId = (tailorOrderId: string) => tailorOrderId.replace(/^tord_/, '');

function savedProfiles(userId: string): MeasurementProfile[] {
  return (readStore<unknown[]>(SAVED_KEY, [], isArray) as MeasurementProfile[]).filter((m) => m?.userId === userId && !!m.values);
}

function readSession(): AuthSession | null {
  try {
    const session = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as AuthSession | null;
    const expires = session ? Date.parse(String(session.expiresAt)) : NaN;
    return session && Number.isFinite(expires) && expires >= Date.now() ? session : null;
  } catch {
    return null;
  }
}
