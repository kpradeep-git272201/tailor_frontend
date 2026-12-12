import { Injectable, inject } from '@angular/core';
import { Observable, Subject, tap } from 'rxjs';
import { PartnerApi } from '../data/partner.api';
import {
  AssignPartnerStaffInput,
  DeclinePartnerRequestInput,
  MeasurementStaffDto,
  PartnerCompanyDto,
  PartnerDashboardDto,
  PartnerJobDto,
} from '../models/measurement-workflow.models';

/** Groups of the partner's jobs (Incoming requests / Assigned jobs / Completed jobs / Job history). */
export type PartnerJobGroup = 'incoming' | 'assigned' | 'completed' | 'history';

export const PARTNER_JOB_GROUPS: { id: PartnerJobGroup; label: string }[] = [
  { id: 'incoming', label: 'Incoming' },
  { id: 'assigned', label: 'Assigned' },
  { id: 'completed', label: 'Completed' },
  { id: 'history', label: 'History' },
];

export function inPartnerGroup(job: PartnerJobDto, group: PartnerJobGroup): boolean {
  const s = job.request.status;
  if (group === 'incoming') return s === 'requested';
  if (group === 'assigned') return s === 'accepted';
  if (group === 'completed') return s === 'completed';
  return true;
}

/** PartnerService — the measurement company's dashboard, requests and jobs. */
@Injectable({
  providedIn: 'root',
})
export class PartnerService {
  private readonly api = inject(PartnerApi);
  private readonly changed$ = new Subject<void>();

  public readonly changes$ = this.changed$.asObservable();

  public getDashboard(): Observable<PartnerDashboardDto> {
    return this.api.getDashboard();
  }

  public getCompany(): Observable<PartnerCompanyDto> {
    return this.api.getCompany();
  }

  public listJobs(): Observable<PartnerJobDto[]> {
    return this.api.listJobs();
  }

  public listActiveStaff(): Observable<MeasurementStaffDto[]> {
    return this.api.listActiveStaff();
  }

  public accept(id: string): Observable<PartnerJobDto> {
    return this.api.accept(id).pipe(tap(() => this.changed$.next()));
  }

  public decline(id: string, input: DeclinePartnerRequestInput): Observable<PartnerJobDto> {
    return this.api.decline(id, input).pipe(tap(() => this.changed$.next()));
  }

  public assignStaff(id: string, input: AssignPartnerStaffInput): Observable<PartnerJobDto> {
    return this.api.assignStaff(id, input).pipe(tap(() => this.changed$.next()));
  }
}
