import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { MockDataService } from '../../../core/mock/mock-data.service';
import { MeasurementGuideConfig } from '../models/measurement-guide.models';

/**
 * The visual measurement guide configuration (measurements/measurement-guides.json, app
 * content like the measurement templates). Null when it cannot be loaded: the guide is
 * optional and never blocks taking measurements.
 */
@Injectable({
  providedIn: 'root',
})
export class MeasurementGuideService {
  private readonly mockData = inject(MockDataService);

  public getGuide(): Observable<MeasurementGuideConfig | null> {
    return this.mockData
      .load<MeasurementGuideConfig | null>('measurements/measurement-guides.json', null)
      .pipe(map((c) => (c && c.figures && c.marks ? { ...c, articles: c.articles ?? {} } : null)));
  }
}
