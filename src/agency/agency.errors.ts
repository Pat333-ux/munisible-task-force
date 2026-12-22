
export type AgencyErrorCode =
  | "AGENCY_NOT_FOUND"
  | "AGENCY_ALREADY_EXISTS"
  | "AGENCY_VALIDATION_FAILED"
  | "AGENCY_INVALID_STATUS_TRANSITION"
  | "AGENCY_UNAUTHORIZED"
  | "AGENCY_FORBIDDEN"
  | "AGENCY_AUTHORIZATION_EXPIRED"
  | "AGENCY_AUTHORIZATION_REVOKED"
  | "AGENCY_USER_INACTIVE"
  | "AGENCY_INVALID_REQUEST"
  | "AGENCY_PERSISTENCE_FAILURE"
  | "AGENCY_CONFLICT"
  | "AGENCY_INTERNAL_ERROR";

export interface AgencyErrorDetails {
  field?: string;
  reason?: string;
  correlationId?: string;
}

export interface AgencyErrorOptions {
  code: AgencyErrorCode;
  message: string;
  statusCode: number;
  details?: AgencyErrorDetails;
  cause?: unknown;
  exposeDetails?: boolean;
}

/**
 * Base domain error for the agency subsystem.
 *
 * Internal causes are retained for controlled server-side diagnostics.
 * They must never be serialized directly into public API responses.
 */
export class AgencyDomainError extends Error {
  public readonly code: AgencyErrorCode;
  public readonly statusCode: number;
  public readonly details?: AgencyErrorDetails;
  public readonly cause?: unknown;
  public readonly exposeDetails: boolean;

  constructor(options: AgencyErrorOptions) {
    super(options.message);

    this.name = "AgencyDomainError";
    this.code = options.code;
    this.statusCode = options.statusCode;
    this.details = options.details;
    this.cause = options.cause;
    this.exposeDetails = options.exposeDetails ?? false;

    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class AgencyNotFoundError extends AgencyDomainError {
  constructor(agencyId?: string) {
    super({
      code: "AGENCY_NOT_FOUND",
      message: "The requested agency was not found.",
      statusCode: 404,
      details: agencyId
        ? { field: "agencyId", reason: "No matching agency exists." }
        : undefined
    });

    this.name = "AgencyNotFoundError";
  }
}

export class AgencyAlreadyExistsError extends AgencyDomainError {
  constructor() {
    super({
      code: "AGENCY_ALREADY_EXISTS",
      message: "An agency with the supplied identity already exists.",
      statusCode: 409
    });

    this.name = "AgencyAlreadyExistsError";
  }
}

export class AgencyValidationError extends AgencyDomainError {
  constructor(
    message = "The agency request did not pass validation.",
    details?: AgencyErrorDetails
  ) {
    super({
      code: "AGENCY_VALIDATION_FAILED",
      message,
      statusCode: 400,
      details
    });

    this.name = "AgencyValidationError";
  }
}

export class AgencyInvalidStatusTransitionError extends AgencyDomainError {
  constructor() {
    super({
      code: "AGENCY_INVALID_STATUS_TRANSITION",
      message: "The requested participation status change is not permitted.",
      statusCode: 409
    });

    this.name = "AgencyInvalidStatusTransitionError";
  }
}

export class AgencyUnauthorizedError extends AgencyDomainError {
  constructor() {
    super({
      code: "AGENCY_UNAUTHORIZED",
      message: "Authentication is required.",
      statusCode: 401
    });

    this.name = "AgencyUnauthorizedError";
  }
}

export class AgencyForbiddenError extends AgencyDomainError {
  constructor() {
    super({
      code: "AGENCY_FORBIDDEN",
      message: "You are not authorized to perform this operation.",
      statusCode: 403
    });

    this.name = "AgencyForbiddenError";
  }
}

export class AgencyAuthorizationExpiredError extends AgencyDomainError {
  constructor() {
    super({
      code: "AGENCY_AUTHORIZATION_EXPIRED",
      message: "The required agency authorization has expired.",
      statusCode: 403
    });

    this.name = "AgencyAuthorizationExpiredError";
  }
}

export class AgencyAuthorizationRevokedError extends AgencyDomainError {
  constructor() {
    super({
      code: "AGENCY_AUTHORIZATION_REVOKED",
      message: "The required agency authorization is no longer active.",
      statusCode: 403
    });

    this.name = "AgencyAuthorizationRevokedError";
  }
}

export class AgencyUserInactiveError extends AgencyDomainError {
  constructor() {
    super({
      code: "AGENCY_USER_INACTIVE",
      message: "The user account is not active.",
      statusCode: 403
    });

    this.name = "AgencyUserInactiveError";
  }
}

export class AgencyConflictError extends AgencyDomainError {
  constructor(message = "The requested operation conflicts with current agency state.") {
    super({
      code: "AGENCY_CONFLICT",
      message,
      statusCode: 409
    });

    this.name = "AgencyConflictError";
  }
}

export class AgencyPersistenceError extends AgencyDomainError {
  constructor(cause?: unknown) {
    super({
      code: "AGENCY_PERSISTENCE_FAILURE",
      message: "The agency record could not be stored or retrieved.",
      statusCode: 500,
      cause
    });

    this.name = "AgencyPersistenceError";
  }
}

export class AgencyInternalError extends AgencyDomainError {
  constructor(cause?: unknown) {
    super({
      code: "AGENCY_INTERNAL_ERROR",
      message: "An unexpected agency subsystem error occurred.",
      statusCode: 500,
      cause
    });

    this.name = "AgencyInternalError";
  }
}

/**
 * Safe error serialization for HTTP responses.
 *
 * Never return stack traces, causes, SQL messages, credentials,
 * or other internal diagnostic data to API clients.
 */
export interface AgencyPublicError {
  success: false;
  error: {
    code: AgencyErrorCode;
    message: string;
    correlationId?: string;
    details?: AgencyErrorDetails;
  };
}

export function toAgencyPublicError(
  error: unknown,
  correlationId?: string
): {
  statusCode: number;
  body: AgencyPublicError;
} {
  if (error instanceof AgencyDomainError) {
    return {
      statusCode: error.statusCode,
      body: {
        success: false,
        error: {
          code: error.code,
          message: error.message,
          ...(correlationId
            ? { correlationId }
            : {}),
          ...(error.exposeDetails && error.details
            ? { details: error.details }
            : {})
        }
      }
    };
  }

  return {
    statusCode: 500,
    body: {
      success: false,
      error: {
        code: "AGENCY_INTERNAL_ERROR",
        message: "An unexpected agency subsystem error occurred.",
        ...(correlationId
          ? { correlationId }
          : {})
      }
    }
  };
}
