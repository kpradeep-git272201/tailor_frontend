import { Injectable, inject } from '@angular/core';
import { Observable, from, map, switchMap } from 'rxjs';
import { MockApi } from '../mock/mock-api.service';
import { readMockSession } from '../mock/mock-session';
import { newUuid } from '../../shared/utils/id.utils';
import { imageFileError } from '../../shared/utils/image.utils';
import { MOCK_MEDIA_SCHEME, MediaImageDto, MediaPurpose } from './media.models';
import { MockMediaStore } from './mock-media.store';
import type { MediaApi } from './media.api';

export const MEDIA_TABLE = 'media/images.json';
const PURPOSES: readonly MediaPurpose[] = ['tailor_profile', 'shop_logo', 'shop_gallery', 'measurement_sheet'];

/**
 * MediaApi simulated on the device: checks the file like the server, keeps the file in the
 * device's image store (IndexedDB) and its metadata in the mock table media/images.json.
 * JSON records never hold the image bytes, only `mock-media://<id>`.
 */
@Injectable({
  providedIn: 'root',
})
export class MockMediaApi implements MediaApi {
  private readonly mock = inject(MockApi);
  private readonly store = inject(MockMediaStore);

  public upload(file: Blob, purpose: MediaPurpose, fileName: string): Observable<MediaImageDto> {
    return this.mock.sendData(() => {
      const session = readMockSession();
      if (!session) return this.mock.error(401);
      if (!PURPOSES.includes(purpose)) return this.mock.invalid([{ field: 'purpose', message: 'Unknown image purpose.' }]);
      const problem = imageFileError(file);
      if (problem) return this.mock.invalid([{ field: 'file', message: problem }]);
      const id = `img_${newUuid()}`;
      const dto: MediaImageDto = {
        id,
        ownerUserId: session.user.id,
        purpose,
        url: `${MOCK_MEDIA_SCHEME}${id}`,
        fileName: fileName.slice(0, 120),
        contentType: file.type,
        sizeBytes: file.size,
        width: null,
        height: null,
        createdAt: new Date().toISOString(),
        selfRegistered: session.user.selfRegistered === true,
      };
      return from(this.store.put(id, file)).pipe(
        switchMap(() => [this.mock.upsert(MEDIA_TABLE, dto)]),
        map((saved) => this.mock.ok(saved, 'Image uploaded.', 201))
      );
    });
  }
}
