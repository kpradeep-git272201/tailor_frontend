import { Pipe, PipeTransform, inject } from '@angular/core';
import { Observable, from, of } from 'rxjs';
import { MOCK_MEDIA_SCHEME } from './media.models';
import { MockMediaStore } from './mock-media.store';

/**
 * Displayable source of an image URL: https / asset URLs as they are; `mock-media://<id>`
 * (mock uploads) read from the device's image store. Use with async:
 * `<img [src]="(url | mediaUrl | async) ?? ''" />`.
 */
@Pipe({
  name: 'mediaUrl',
  standalone: true,
})
export class MediaUrlPipe implements PipeTransform {
  private readonly store = inject(MockMediaStore);

  public transform(url: string | null | undefined): Observable<string | null> {
    if (!url) return of(null);
    if (!url.startsWith(MOCK_MEDIA_SCHEME)) return of(url);
    return from(this.store.objectUrl(url.slice(MOCK_MEDIA_SCHEME.length)));
  }
}
