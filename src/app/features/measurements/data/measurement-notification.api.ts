import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_CONFIG } from '../../../core/api/api.config';
import { ApiClient } from '../../../core/api/api-client.service';
import { API_ENDPOINTS } from '../../../core/api/api-endpoints';
import { MeasurementNotificationDto } from '../models/measurement-workflow.models';
import { MockMeasurementNotificationApi } from './mock-measurement-notification.api';

/**
 * Measurement notifications of the signed-in user, for the role they act as
 * (GET /me/notifications/measurements). The server writes them on every workflow event
 * (order accepted, job assigned, partner request answered, visit scheduled, measurements
 * submitted / approved, re-measurement requested / accepted / completed).
 */
@Injectable({
  providedIn: 'root',
  useFactory: () => (inject(API_CONFIG).dataSource === 'http' ? inject(HttpMeasurementNotificationApi) : inject(MockMeasurementNotificationApi)),
})
export abstract class MeasurementNotificationApi {
  /** Newest first. */
  public abstract list(): Observable<MeasurementNotificationDto[]>;
  /** POST …/read → number of notifications marked */
  public abstract markRead(ids: readonly string[]): Observable<{ updated: number }>;
}

@Injectable({
  providedIn: 'root',
})
export class HttpMeasurementNotificationApi implements MeasurementNotificationApi {
  private readonly api = inject(ApiClient);

  public list(): Observable<MeasurementNotificationDto[]> {
    return this.api.get(API_ENDPOINTS.measurementNotifications.list);
  }
  public markRead(ids: readonly string[]): Observable<{ updated: number }> {
    return this.api.post(API_ENDPOINTS.measurementNotifications.read, { ids });
  }
}
