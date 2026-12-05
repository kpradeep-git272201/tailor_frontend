import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map } from 'rxjs';
import {
  DEFAULT_WORKFLOW_SETTINGS,
  DEFAULT_WORKING_CALENDAR,
  DeliveryEstimate,
  ScheduleJob,
  SchedulingContext,
  TailorCapacity,
  TailorWorkload,
  WorkflowSettings,
  WorkingCalendar,
} from '../models/stitching-schedule.models';
import { estimateDeliveries } from '../utils/delivery-schedule.utils';
import { MockDataService } from '../../../core/mock/mock-data.service';
import { StitchingMasterService } from './stitching-master.service';
import { toLocalDateString } from '../../../shared/utils/date.utils';

/**
 * DeliveryScheduleService — loads the scheduling data (tailor capacity and
 * workload, working calendar, workflow settings, stitching hours) and works out
 * tentative delivery dates with delivery-schedule.utils.
 *
 * "Today" is taken when the data is combined, so every calculation starts from
 * the current date. Future API: GET /api/v1/tailors/capacity, /tailors/workload,
 * /calendar and /settings/workflow; ideally the server returns the estimates
 * with the cart (see API_CONTRACTS.md) and this service only maps them.
 */
@Injectable({
  providedIn: 'root',
})
export class DeliveryScheduleService {
  private readonly mockData = inject(MockDataService);
  private readonly master = inject(StitchingMasterService);

  public getCapacity(): Observable<TailorCapacity[]> {
    return this.mockData.load<TailorCapacity[]>('tailors/tailor-capacity.json', []);
  }

  public getWorkload(): Observable<TailorWorkload[]> {
    return this.mockData.load<TailorWorkload[]>('tailors/tailor-workload.json', []);
  }

  /** Falls back to Monday–Saturday without holidays when the calendar cannot be loaded. */
  public getCalendar(): Observable<WorkingCalendar> {
    return this.mockData
      .load<WorkingCalendar | null>('settings/working-calendar.json', null)
      .pipe(map((calendar) => ({ ...DEFAULT_WORKING_CALENDAR, ...(calendar ?? {}) })));
  }

  /** Missing values fall back to the defaults (2 trial days, 1 buffer day). */
  public getSettings(): Observable<WorkflowSettings> {
    return this.mockData
      .load<Partial<WorkflowSettings> | null>('settings/workflow-settings.json', null)
      .pipe(map((settings) => ({ ...DEFAULT_WORKFLOW_SETTINGS, ...(settings ?? {}) })));
  }

  public getContext(): Observable<SchedulingContext> {
    return forkJoin({
      settings: this.getSettings(),
      calendar: this.getCalendar(),
      capacity: this.getCapacity(),
      workload: this.getWorkload(),
      standards: this.master.getStandards(),
    }).pipe(map((data) => ({ ...data, today: toLocalDateString(new Date()) })));
  }

  /** Tentative schedule of the jobs (queue order per tailor), keyed by cartItemId. */
  public estimate(jobs: readonly ScheduleJob[]): Observable<Map<string, DeliveryEstimate>> {
    return this.getContext().pipe(map((ctx) => estimateDeliveries(jobs, ctx)));
  }
}
