import { Injectable, inject } from '@angular/core';
import { Observable, Subject, catchError, of, tap } from 'rxjs';
import { MeasurementNotificationApi } from '../data/measurement-notification.api';
import { MeasurementNotificationDto, MeasurementNotificationType } from '../models/measurement-workflow.models';

/** The text of each notification; `subject` is the staff member, company or article it is about. */
export const MEASUREMENT_NOTIFICATION_TEXT: Record<MeasurementNotificationType, (subject: string | null) => { title: string; body: string }> = {
  order_accepted: () => ({ title: 'Order accepted', body: 'Your tailor accepted the order and will arrange your measurements.' }),
  job_assigned: (s) => ({ title: 'New measurement job', body: s ? `You were assigned a measurement job (${s}).` : 'You were assigned a measurement job.' }),
  partner_request_received: (s) => ({ title: 'New measurement request', body: `${s ?? 'A tailor'} asked your company to take measurements.` }),
  partner_request_accepted: (s) => ({ title: 'Request accepted', body: `${s ?? 'The measurement company'} accepted your measurement request.` }),
  partner_request_declined: (s) => ({ title: 'Request declined', body: `${s ?? 'The measurement company'} declined your request. Choose another way to measure.` }),
  partner_staff_assigned: (s) => ({ title: 'Partner staff assigned', body: `${s ?? 'Partner staff'} will take the measurements.` }),
  visit_scheduled: (s) => ({ title: 'Measurement visit scheduled', body: s ? `${s} will visit to take the measurements.` : 'A measurement visit is scheduled.' }),
  measurement_submitted: (s) => ({ title: 'Measurements submitted', body: `New measurements${s ? ` for ${s}` : ''} are waiting for the customer’s approval.` }),
  approval_pending: (s) => ({ title: 'Please approve your measurements', body: `Your ${s ? s.toLowerCase() + ' ' : ''}measurements are ready for review.` }),
  measurement_approved: (s) => ({ title: 'Measurements approved', body: `The customer approved the measurements${s ? ` for ${s}` : ''}.` }),
  remeasurement_requested: (s) => ({ title: 'Re-measurement requested', body: `The customer asked for new measurements${s ? ` for ${s}` : ''}. Review the request.` }),
  remeasurement_accepted: (s) => ({ title: 'Re-measurement accepted', body: `Your tailor accepted your re-measurement request${s ? ` for ${s}` : ''}.` }),
  remeasurement_completed: (s) => ({ title: 'New measurements ready', body: `New measurements${s ? ` for ${s}` : ''} were taken. Please review them.` }),
  reschedule_requested: (s) => ({ title: 'Visit reschedule requested', body: `The customer asked for a new measurement visit${s ? ` (${s.toLowerCase()})` : ''}. Accept it and schedule the visit.` }),
  reschedule_accepted: () => ({ title: 'Visit being rescheduled', body: 'Your tailor accepted your request and is arranging a new measurement visit.' }),
};

/** MeasurementNotificationService — the signed-in user's measurement notifications (active role). */
@Injectable({
  providedIn: 'root',
})
export class MeasurementNotificationService {
  private readonly api = inject(MeasurementNotificationApi);
  private readonly changed$ = new Subject<void>();

  public readonly changes$ = this.changed$.asObservable();

  /** Never errors: a page can do without its updates. */
  public listOrEmpty(): Observable<MeasurementNotificationDto[]> {
    return this.api.list().pipe(catchError(() => of([] as MeasurementNotificationDto[])));
  }

  public markRead(ids: readonly string[]): Observable<{ updated: number }> {
    return this.api.markRead(ids).pipe(tap(() => this.changed$.next()));
  }
}
