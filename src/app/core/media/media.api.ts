import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_CONFIG } from '../api/api.config';
import { ApiClient } from '../api/api-client.service';
import { API_ENDPOINTS } from '../api/api-endpoints';
import { MediaImageDto, MediaPurpose } from './media.models';
import { MockMediaApi } from './mock-media.api';

/**
 * Image uploads. The backend stores the file (e.g. S3) and returns its metadata and URL;
 * profile and shop records keep only the image id + URL. Errors are ApiError
 * (422 wrong type / too large, 401 signed out).
 */
@Injectable({
  providedIn: 'root',
  useFactory: () => (inject(API_CONFIG).dataSource === 'http' ? inject(HttpMediaApi) : inject(MockMediaApi)),
})
export abstract class MediaApi {
  /** POST /media/images (multipart: file, purpose) — owned by the signed-in user */
  public abstract upload(file: Blob, purpose: MediaPurpose, fileName: string): Observable<MediaImageDto>;
}

/** MediaApi over HTTP. */
@Injectable({
  providedIn: 'root',
})
export class HttpMediaApi implements MediaApi {
  private readonly api = inject(ApiClient);

  public upload(file: Blob, purpose: MediaPurpose, fileName: string): Observable<MediaImageDto> {
    const form = new FormData();
    form.append('file', file, fileName);
    form.append('purpose', purpose);
    return this.api.post<MediaImageDto>(API_ENDPOINTS.media.images, form);
  }
}
