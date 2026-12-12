import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { MockApi } from '../../../core/mock/mock-api.service';
import { readMockSession } from '../../../core/mock/mock-session';
import { MeasurementNotificationDto } from '../models/measurement-workflow.models';
import { MockMeasurementStore } from './mock-measurement.store';
import type { MeasurementNotificationApi } from './measurement-notification.api';

/** MeasurementNotificationApi simulated on this device: only the signed-in user's notifications for the active role. */
@Injectable({
  providedIn: 'root',
})
export class MockMeasurementNotificationApi implements MeasurementNotificationApi {
  private readonly mock = inject(MockApi);
  private readonly store = inject(MockMeasurementStore);

  public list(): Observable<MeasurementNotificationDto[]> {
    return this.mock.sendData(() => {
      const session = readMockSession();
      if (!session) return this.mock.error(401);
      return this.mock.with(this.store.notifications(), (all) =>
        this.mock.ok(
          all
            .filter((n) => n.recipientUserId === session.user.id && n.recipientRole === (session.activeRole ?? 'customer'))
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        )
      );
    });
  }

  public markRead(ids: readonly string[]): Observable<{ updated: number }> {
    return this.mock.sendData(() => {
      const session = readMockSession();
      if (!session) return this.mock.error(401);
      return this.mock.with(this.store.notifications(), (all) => {
        const at = new Date().toISOString();
        const mine = all.filter((n) => ids.includes(n.id) && n.recipientUserId === session.user.id && !n.readAt);
        for (const n of mine) this.store.markNotificationRead(n, at);
        return this.mock.ok({ updated: mine.length });
      });
    });
  }
}
