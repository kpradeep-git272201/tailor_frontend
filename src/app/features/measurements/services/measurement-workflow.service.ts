import { Injectable, inject } from '@angular/core';
import { Observable, Subject, catchError, from, map, of, switchMap, tap, throwError } from 'rxjs';
import { ApiError } from '../../../core/api/api.models';
import { MediaApi } from '../../../core/media/media.api';
import { MEDIA_JPEG_QUALITY, MEDIA_MAX_SIDE, MediaImageDto } from '../../../core/media/media.models';
import { IMAGE_MAX_BYTES, IMAGE_TYPES, imageFileError, resizeImage } from '../../../shared/utils/image.utils';
import { MeasurementTemplate } from '../../customer/models/account.models';
import { MeasurementService } from '../../customer/services/measurement.service';
import { MeasurementApi } from '../data/measurement.api';
import {
  ChooseMethodRequest,
  OrderWorkflowDto,
  RequestRescheduleInput,
  SaveMeasurementsRequest,
  ScheduleVisitRequest,
  StaffAssignmentDto,
} from '../models/measurement-workflow.models';

/** Largest original photo accepted before shrinking (camera photos are often over 5 MB). */
const SHEET_SOURCE_MAX_BYTES = 25 * 1024 * 1024;

/**
 * MeasurementWorkflowService — the customer's and the measurement staff's side of
 * the order measurement workflow (the tailor's side is in TailorOrderService).
 * Every action emits on `changes$` so open pages reload.
 */
@Injectable({
  providedIn: 'root',
})
export class MeasurementWorkflowService {
  private readonly api = inject(MeasurementApi);
  private readonly measurements = inject(MeasurementService);
  private readonly media = inject(MediaApi);
  private readonly changed$ = new Subject<void>();

  /** Emits after any measurement change. */
  public readonly changes$ = this.changed$.asObservable();

  /**
   * Uploads a photo of a handwritten measurement sheet (camera or gallery). Phone photos may be
   * large: the type is checked first, the image is shrunk to keep the handwriting legible
   * (longest side 2048 px, high JPEG quality), and only then the 5 MB upload limit applies.
   */
  public uploadSheetPhoto(file: File): Observable<MediaImageDto> {
    const fail = (message: string) => throwError(() => new ApiError(422, 'VALIDATION_FAILED', message, [{ field: 'file', message }]));
    if (!IMAGE_TYPES.includes(file.type)) return fail('Choose a JPG, PNG or WebP image.');
    if (file.size === 0) return fail('This file is empty. Choose another image.');
    if (file.size > SHEET_SOURCE_MAX_BYTES) return fail('This photo is too large. Choose one under 25 MB.');
    return from(resizeImage(file, MEDIA_MAX_SIDE.measurement_sheet, false, MEDIA_JPEG_QUALITY.measurement_sheet)).pipe(
      switchMap((prepared) => {
        const problem = imageFileError(prepared.blob);
        return problem ? fail(problem === 'Choose an image smaller than 5 MB.' ? `The photo is still over ${IMAGE_MAX_BYTES / 1024 / 1024} MB after shrinking. Take it again a little further away.` : problem) : this.media.upload(prepared.blob, 'measurement_sheet', file.name || 'sheet.jpg');
      })
    );
  }

  /** Every template version (records keep the version they were taken with). */
  public templates(): Observable<MeasurementTemplate[]> {
    return this.measurements.getTemplates().pipe(map((t) => t ?? []));
  }

  /* ------------------------------------------------------------ Customer */

  public listOrderWorkflows(): Observable<OrderWorkflowDto[]> {
    return this.api.listOrderWorkflows();
  }

  /** The workflows of one customer order (one per tailor); an empty list when unavailable. */
  public workflowsOfOrder(orderId: string): Observable<OrderWorkflowDto[]> {
    return this.api.listOrderWorkflows().pipe(map((list) => list.filter((w) => w.orderId === orderId)));
  }

  /** Like workflowsOfOrder, but never errors (a list card can do without it). */
  public workflowsOrEmpty(): Observable<OrderWorkflowDto[]> {
    return this.api.listOrderWorkflows().pipe(catchError(() => of([])));
  }

  public getOrderWorkflow(tailorOrderId: string): Observable<OrderWorkflowDto> {
    return this.api.getOrderWorkflow(tailorOrderId);
  }

  public chooseMethod(tailorOrderId: string, itemId: string, request: ChooseMethodRequest): Observable<OrderWorkflowDto> {
    return this.api.chooseMethod(tailorOrderId, itemId, request).pipe(tap(() => this.changed$.next()));
  }

  /** The measurement visit did not happen (staff did not come, the customer was away). */
  public requestReschedule(tailorOrderId: string, request: RequestRescheduleInput): Observable<OrderWorkflowDto> {
    return this.api.requestReschedule(tailorOrderId, request).pipe(tap(() => this.changed$.next()));
  }

  /* --------------------------------------------------------------- Staff */

  public listAssignments(): Observable<StaffAssignmentDto[]> {
    return this.api.listStaffAssignments();
  }

  public getAssignment(id: string): Observable<StaffAssignmentDto> {
    return this.api.getStaffAssignment(id);
  }

  public scheduleVisit(id: string, request: ScheduleVisitRequest): Observable<StaffAssignmentDto> {
    return this.api.scheduleVisit(id, request).pipe(tap(() => this.changed$.next()));
  }

  public confirmVisit(id: string): Observable<StaffAssignmentDto> {
    return this.api.confirmVisit(id).pipe(tap(() => this.changed$.next()));
  }

  public startVisit(id: string): Observable<StaffAssignmentDto> {
    return this.api.startVisit(id).pipe(tap(() => this.changed$.next()));
  }

  public saveDraft(id: string, itemId: string, request: SaveMeasurementsRequest): Observable<StaffAssignmentDto> {
    return this.api.saveDraft(id, itemId, request).pipe(tap(() => this.changed$.next()));
  }

  public submit(id: string, itemId: string, request: SaveMeasurementsRequest): Observable<StaffAssignmentDto> {
    return this.api.submitMeasurements(id, itemId, request).pipe(tap(() => this.changed$.next()));
  }
}
