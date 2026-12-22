
import { describe, expect, it } from "vitest";

import {
  AgencyAlreadyExistsError,
  AgencyAuthorizationExpiredError,
  AgencyAuthorizationRevokedError,
  AgencyConflictError,
  AgencyDomainError,
  AgencyForbiddenError,
  AgencyInternalError,
  AgencyInvalidStatusTransitionError,
  AgencyNotFoundError,
  AgencyPersistenceError,
  AgencyUnauthorizedError,
  AgencyUserInactiveError,
  AgencyValidationError,
  toAgencyPublicError
} from "../../src/agency/agency.errors";

describe("Agency domain errors", () => {
  it("creates a correctly identified not-found error", () => {
    const error = new AgencyNotFoundError("agency-001");

    expect(error).toBeInstanceOf(AgencyDomainError);
    expect(error.code).toBe("AGENCY_NOT_FOUND");
    expect(error.statusCode).toBe(404);
  });

  it("creates a duplicate agency conflict", () => {
    const error = new AgencyAlreadyExistsError();

    expect(error.code).toBe("AGENCY_ALREADY_EXISTS");
    expect(error.statusCode).toBe(409);
  });

  it("creates a validation error", () => {
    const error = new AgencyValidationError(
      "Invalid registration data.",
      {
        field: "legalName",
        reason: "Required."
      }
    );

    expect(error.code).toBe("AGENCY_VALIDATION_FAILED");
    expect(error.statusCode).toBe(400);
    expect(error.details?.field).toBe("legalName");
  });

  it("creates a lifecycle transition error", () => {
    const error = new AgencyInvalidStatusTransitionError();

    expect(error.code).toBe(
      "AGENCY_INVALID_STATUS_TRANSITION"
    );
    expect(error.statusCode).toBe(409);
  });

  it("creates an authentication error", () => {
    const error = new AgencyUnauthorizedError();

    expect(error.code).toBe("AGENCY_UNAUTHORIZED");
    expect(error.statusCode).toBe(401);
  });

  it("creates an authorization error", () => {
    const error = new AgencyForbiddenError();

    expect(error.code).toBe("AGENCY_FORBIDDEN");
    expect(error.statusCode).toBe(403);
  });

  it("creates an expired authorization error", () => {
    const error = new AgencyAuthorizationExpiredError();

    expect(error.code).toBe("AGENCY_AUTHORIZATION_EXPIRED");
    expect(error.statusCode).toBe(403);
  });

  it("creates a revoked authorization error", () => {
    const error = new AgencyAuthorizationRevokedError();

    expect(error.code).toBe("AGENCY_AUTHORIZATION_REVOKED");
    expect(error.statusCode).toBe(403);
  });

  it("creates an inactive-user error", () => {
    const error = new AgencyUserInactiveError();

    expect(error.code).toBe("AGENCY_USER_INACTIVE");
    expect(error.statusCode).toBe(403);
  });

  it("creates a general conflict error", () => {
    const error = new AgencyConflictError();

    expect(error.code).toBe("AGENCY_CONFLICT");
    expect(error.statusCode).toBe(409);
  });

  it("creates a persistence error without exposing its cause", () => {
    const internalCause = new Error(
      "Database password and connection details."
    );

    const error = new AgencyPersistenceError(internalCause);

    expect(error.code).toBe("AGENCY_PERSISTENCE_FAILURE");
    expect(error.statusCode).toBe(500);
    expect(error.cause).toBe(internalCause);
    expect(error.message).not.toContain("password");
  });

  it("creates an internal error without exposing its cause", () => {
    const internalCause = new Error(
      "Internal service configuration details."
    );

    const error = new AgencyInternalError(internalCause);

    expect(error.code).toBe("AGENCY_INTERNAL_ERROR");
    expect(error.statusCode).toBe(500);
    expect(error.cause).toBe(internalCause);
  });
});

describe("Agency public error serialization", () => {
  it("serializes a domain error using its safe public message", () => {
    const error = new AgencyNotFoundError();

    const result = toAgencyPublicError(error);

    expect(result.statusCode).toBe(404);
    expect(result.body.success).toBe(false);
    expect(result.body.error.code).toBe("AGENCY_NOT_FOUND");
    expect(result.body.error.message).toBe(
      "The requested agency was not found."
    );
  });

  it("includes a correlation ID when supplied", () => {
    const result = toAgencyPublicError(
      new AgencyForbiddenError(),
      "corr-001"
    );

    expect(result.body.error.correlationId).toBe("corr-001");
  });

  it("does not expose diagnostic details by default", () => {
    const error = new AgencyValidationError(
      "Invalid request.",
      {
        field: "email",
        reason: "Private validation context."
      }
    );

    const result = toAgencyPublicError(error);

    expect(result.body.error.details).toBeUndefined();
  });

  it("does not expose internal causes or stack traces", () => {
    const error = new AgencyPersistenceError(
      new Error("Sensitive SQL and database credentials.")
    );

    const result = toAgencyPublicError(
      error,
      "corr-002"
    );

    const serialized = JSON.stringify(result);

    expect(serialized).not.toContain("Sensitive SQL");
    expect(serialized).not.toContain("credentials");
    expect(serialized).not.toContain("stack");
  });

  it("converts unknown errors into a generic internal error", () => {
    const error = new Error(
      "Private server configuration and credentials."
    );

    const result = toAgencyPublicError(error);

    expect(result.statusCode).toBe(500);
    expect(result.body.error.code).toBe(
      "AGENCY_INTERNAL_ERROR"
    );
    expect(result.body.error.message).toBe(
      "An unexpected agency subsystem error occurred."
    );

    expect(JSON.stringify(result)).not.toContain(
      "credentials"
    );
  });

  it("handles non-Error thrown values safely", () => {
    const result = toAgencyPublicError({
      secret: "private-data"
    });

    expect(result.statusCode).toBe(500);
    expect(result.body.error.code).toBe(
      "AGENCY_INTERNAL_ERROR"
    );

    expect(JSON.stringify(result)).not.toContain(
      "private-data"
    );
  });

  it("does not reveal protected details unless explicitly enabled", () => {
    const error = new AgencyDomainError({
      code: "AGENCY_VALIDATION_FAILED",
      message: "Validation failed.",
      statusCode: 400,
      details: {
        field: "contact",
        reason: "Internal validation detail."
      },
      exposeDetails: true
    });

    const result = toAgencyPublicError(error);

    expect(result.body.error.details).toEqual({
      field: "contact",
      reason: "Internal validation detail."
    });
  });

  it("preserves the original error prototype", () => {
    const error = new AgencyNotFoundError();

    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(AgencyDomainError);
    expect(error.name).toBe("AgencyNotFoundError");
  });
});
