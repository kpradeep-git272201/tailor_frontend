/**
 * The response envelope every backend endpoint returns (and the mock data sources reproduce).
 *
 * Success:  { success: true,  status, message, data, pagination?, meta }
 * Failure:  { success: false, status, message, error: { code, details? }, meta }
 *
 * Data inside `data` follows the API conventions in docs/project-analysis/API_CONTRACTS.md:
 * opaque string ids, money in integer minor units (`…Minor` + `currency`), ISO 8601 UTC
 * timestamps, `yyyy-MM-dd` calendar dates, and relations referenced by id.
 */
export interface ApiMeta {
  /** Correlates a response with server logs. */
  requestId: string;
  /** When the server produced the response (ISO 8601 UTC). */
  timestamp: string;
}

export interface Pagination {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  hasNext: boolean;
}

export interface ApiSuccessResponse<T> {
  success: true;
  status: number;
  message: string | null;
  data: T;
  /** Present on paged list endpoints only. */
  pagination?: Pagination;
  meta: ApiMeta;
}

export type ApiErrorCode =
  | 'VALIDATION_FAILED'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'SERVER_ERROR'
  | 'NETWORK_ERROR';

/** One invalid field of a request body (422). */
export interface ApiFieldError {
  field: string;
  message: string;
}

export interface ApiErrorResponse {
  success: false;
  status: number;
  message: string;
  error: { code: ApiErrorCode; details?: ApiFieldError[] };
  meta: ApiMeta;
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

/** A page of a list endpoint. */
export interface Page<T> {
  items: T[];
  pagination: Pagination;
}

/** Query of a paged list endpoint. */
export interface PageQuery {
  page?: number;
  pageSize?: number;
}

/**
 * A failed API call, whatever the data source. Pages show `message`;
 * forms map `fieldErrors` onto their fields.
 */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ApiErrorCode,
    message: string,
    public readonly details: ApiFieldError[] = []
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** field → message (first message per field). */
  public get fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const d of this.details) out[d.field] ??= d.message;
    return out;
  }

  public static from(body: ApiErrorResponse): ApiError {
    return new ApiError(body.status, body.error.code, body.message, body.error.details ?? []);
  }
}

/** A user-facing message for any error thrown by a data source. */
export function errorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export function isApiSuccess<T>(body: unknown): body is ApiSuccessResponse<T> {
  return !!body && typeof body === 'object' && (body as ApiSuccessResponse<T>).success === true && 'data' in (body as object);
}

export function isApiError(body: unknown): body is ApiErrorResponse {
  return (
    !!body &&
    typeof body === 'object' &&
    (body as ApiErrorResponse).success === false &&
    typeof (body as ApiErrorResponse).error?.code === 'string'
  );
}
