export const ERROR_CODES = [
  'UNAUTHORIZED',
  'FORBIDDEN',
  'ACCOUNT_EXPIRED',
  'PROVIDER_UNAVAILABLE',
  'PROVIDER_TIMEOUT',
  'TRACK_UNPLAYABLE',
  'DEVICE_OFFLINE',
  'DEVICE_UNSUPPORTED',
  'CAST_FAILED',
  'SEEK_FAILED',
  'MEDIA_UNREACHABLE',
  'LOCAL_FILE_MISSING',
  'LOCAL_SCAN_FAILED',
  'QUEUE_EMPTY',
  'TARGET_UNAVAILABLE',
  'SESSION_CONFLICT',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export type ApiErrorBody = {
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
    requestId?: string;
  };
};

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly statusCode: number;
  readonly details?: unknown;

  constructor(code: ErrorCode, message: string, statusCode = 500, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function toApiError(error: unknown): { statusCode: number; body: ApiErrorBody } {
  if (error instanceof AppError) {
    return {
      statusCode: error.statusCode,
      body: {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details === undefined ? {} : { details: error.details }),
        },
      },
    };
  }

  return {
    statusCode: 500,
    body: {
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
      },
    },
  };
}
