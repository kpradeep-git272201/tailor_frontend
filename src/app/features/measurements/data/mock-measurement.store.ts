import { Injectable, inject } from '@angular/core';
import { Observable, catchError, combineLatest, map, of, take } from 'rxjs';
import { MockApi } from '../../../core/mock/mock-api.service';
import { MockDataService } from '../../../core/mock/mock-data.service';
import { MeasurementTemplate } from '../../customer/models/account.models';
import { SchedulingContext } from '../../booking/models/stitching-schedule.models';
import { DeliveryScheduleService } from '../../booking/services/delivery-schedule.service';
import { TailorLookupsDto, TailorOrderDto, TailorOrderMeasurementSummary } from '../../tailor/models/tailor-portal.models';
import {
  MeasurementAssignmentDto,
  MeasurementMethodChoiceDto,
  MeasurementStaffDto,
  OrderMeasurementRecordDto,
  OrderWorkflowDto,
} from '../models/measurement-workflow.models';
import { allApproved, buildWorkflow, expectedDeliveryFor, itemStatus, orderMeasurementStatus, versionsOf } from '../utils/measurement-workflow.utils';

export const STAFF_TABLE = 'measurements/staff.json';
export const ASSIGNMENTS_TABLE = 'measurements/assignments.json';
export const RECORDS_TABLE = 'measurements/records.json';
export const CHOICES_TABLE = 'measurements/method-choices.json';
const TEMPLATES = 'measurements/measurement-templates.json';

/** Everything the measurement endpoints read, taken once per request. */
export interface MeasurementSnapshot {
  staff: MeasurementStaffDto[];
  assignments: MeasurementAssignmentDto[];
  records: OrderMeasurementRecordDto[];
  choices: MeasurementMethodChoiceDto[];
  templates: MeasurementTemplate[];
  schedule: SchedulingContext | null;
}

/**
 * MOCK BACKEND ONLY — the measurement tables of the simulated server
 * (src/assets/mock-api/measurements, with MockDb writes), shared by the tailor,
 * customer and staff mock data sources so they see the same records.
 * The HTTP data sources never use it.
 */
@Injectable({
  providedIn: 'root',
})
export class MockMeasurementStore {
  private readonly mock = inject(MockApi);
  private readonly mockData = inject(MockDataService);
  private readonly schedule = inject(DeliveryScheduleService);

  public snapshot(): Observable<MeasurementSnapshot> {
    return combineLatest([
      this.mock.table<MeasurementStaffDto>(STAFF_TABLE),
      this.mock.table<MeasurementAssignmentDto>(ASSIGNMENTS_TABLE),
      this.mock.table<OrderMeasurementRecordDto>(RECORDS_TABLE),
      this.mock.table<MeasurementMethodChoiceDto>(CHOICES_TABLE),
      this.mockData.load<MeasurementTemplate[] | null>(TEMPLATES, null),
      this.schedule.getContext().pipe(catchError(() => of(null))),
    ]).pipe(
      take(1),
      map(([staff, assignments, records, choices, templates, schedule]) => ({
        staff,
        assignments,
        records,
        choices,
        templates: Array.isArray(templates) ? templates : [],
        schedule,
      }))
    );
  }

  /** The order's live assignment (the newest one not cancelled). */
  public assignmentOf(snap: MeasurementSnapshot, tailorOrderId: string): MeasurementAssignmentDto | null {
    return (
      snap.assignments
        .filter((a) => a.tailorOrderId === tailorOrderId && a.status !== 'cancelled')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null
    );
  }

  public workflow(order: TailorOrderDto, snap: MeasurementSnapshot, lookups: TailorLookupsDto | null, includeDrafts: boolean): OrderWorkflowDto {
    const assignment = this.assignmentOf(snap, order.id);
    const base = buildWorkflow({ order, assignment, records: snap.records, choices: snap.choices, lookups, expectedDelivery: null, includeDrafts });
    const expectedDelivery = snap.schedule
      ? expectedDeliveryFor(order, { approved: allApproved(base.items), visitAt: base.timestamps.visitScheduledFor }, snap.schedule)
      : order.dueDate;
    return { ...base, timestamps: { ...base.timestamps, expectedDelivery } };
  }

  /** What the order list shows; also sets each item's approvedMeasurementId. */
  public decorate(order: TailorOrderDto, snap: MeasurementSnapshot): TailorOrderDto {
    const assignment = this.assignmentOf(snap, order.id);
    const items = order.items.map((item) => {
      const { versions, draft } = versionsOf(snap.records, order.id, item.id);
      const latest = versions.at(-1) ?? null;
      return { item, latest, status: itemStatus(latest, draft, assignment) };
    });
    const approvedItems = items.filter((i) => i.latest?.status === 'approved').length;
    const measurement: TailorOrderMeasurementSummary = {
      status: orderMeasurementStatus(items),
      approvedItems,
      totalItems: items.length,
      canStartStitching: items.length > 0 && approvedItems === items.length,
    };
    return {
      ...order,
      items: items.map(({ item, latest }) => ({ ...item, approvedMeasurementId: latest?.status === 'approved' ? latest.id : null })),
      measurement,
    };
  }

  public saveAssignment(a: MeasurementAssignmentDto): MeasurementAssignmentDto {
    return this.mock.upsert(ASSIGNMENTS_TABLE, a);
  }

  public saveRecord(r: OrderMeasurementRecordDto): OrderMeasurementRecordDto {
    return this.mock.upsert(RECORDS_TABLE, r);
  }

  public saveChoice(c: MeasurementMethodChoiceDto): MeasurementMethodChoiceDto {
    return this.mock.upsert(CHOICES_TABLE, c);
  }
}
