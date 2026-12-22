
export type AgencyAuditEventType =
  | "AGENCY_REGISTERED"
  | "AGENCY_UPDATED"
  | "AGENCY_APPROVED"
  | "AGENCY_SUSPENDED"
  | "AGENCY_TERMINATED"
  | "AGENCY_USER_CREATED"
  | "AGENCY_USER_UPDATED"
  | "AGENCY_ROLE_CHANGED"
  | "AGENCY_AUTHORIZATION_GRANTED"
  | "AGENCY_AUTHORIZATION_REVOKED"
  | "AGENCY_ACCESS_GRANTED"
  | "AGENCY_ACCESS_DENIED"
  | "AGENCY_CONFIGURATION_CHANGED";

export type AgencyAuditOutcome =
  | "SUCCESS"
  | "DENIED"
  | "REJECTED"
  | "FAILED";

export interface AgencyAuditEvent {
  id: string;
  eventType: AgencyAuditEventType;
  outcome: AgencyAuditOutcome;

  agencyId?: string;
  actorId: string;

  occurredAt: string;
  correlationId: string;

  resourceType: string;
  resourceId?: string;

  reason?: string;

  /**
   * Contains only approved, non-sensitive metadata.
   * Do not place resident PII, credentials, tokens,
   * health information, or complete case records here.
   */
  metadata?: Record<string, string | number | boolean | null>;
}

export interface AgencyAuditRepository {
  append(event: AgencyAuditEvent): Promise<void>;

  findById(
    eventId: string
  ): Promise<AgencyAuditEvent | null>;

  findByAgency(
    agencyId: string,
    limit: number
  ): Promise<AgencyAuditEvent[]>;

  findByCorrelationId(
    correlationId: string
  ): Promise<AgencyAuditEvent[]>;
}

export interface AgencyAuditClock {
  now(): Date;
}

export interface AgencyAuditIdGenerator {
  generate(): string;
}

export interface AgencyAuditInput {
  eventType: AgencyAuditEventType;
  outcome: AgencyAuditOutcome;
  actorId: string;
  correlationId: string;

  agencyId?: string;
  resourceType: string;
  resourceId?: string;
  reason?: string;

  metadata?: Record<string, string | number | boolean | null>;
}

export interface AgencyAuditResult {
  success: boolean;
  event?: AgencyAuditEvent;
  error?: string;
}

const MAX_REASON_LENGTH = 500;
const MAX_RESOURCE_TYPE_LENGTH = 100;
const MAX_CORRELATION_ID_LENGTH = 128;
const MAX_METADATA_ENTRIES = 20;
const MAX_METADATA_KEY_LENGTH = 64;
const MAX_METADATA_STRING_LENGTH = 256;

function isNonEmptyString(value: string): boolean {
  return value.trim().length > 0;
}

function validateMetadata(
  metadata?: Record<string, string | number | boolean | null>
): boolean {
  if (!metadata) {
    return true;
  }

  const entries = Object.entries(metadata);

  if (entries.length > MAX_METADATA_ENTRIES) {
    return false;
  }

  for (const [key, value] of entries) {
    if (
      !isNonEmptyString(key) ||
      key.length > MAX_METADATA_KEY_LENGTH
    ) {
      return false;
    }

    if (
      typeof value === "string" &&
      value.length > MAX_METADATA_STRING_LENGTH
    ) {
      return false;
    }

    if (
      value !== null &&
      typeof value !== "string" &&
      typeof value !== "number" &&
      typeof value !== "boolean"
    ) {
      return false;
    }

    if (
      typeof value === "number" &&
      !Number.isFinite(value)
    ) {
      return false;
    }
  }

  return true;
}

export class AgencyAuditService {
  constructor(
    private readonly repository: AgencyAuditRepository,
    private readonly clock: AgencyAuditClock,
    private readonly ids: AgencyAuditIdGenerator
  ) {}

  async record(
    input: AgencyAuditInput
  ): Promise<AgencyAuditResult> {
    if (
      !isNonEmptyString(input.actorId) ||
      !isNonEmptyString(input.correlationId) ||
      !isNonEmptyString(input.resourceType)
    ) {
      return {
        success: false,
        error: "INVALID_AUDIT_IDENTITY"
      };
    }

    if (
      input.correlationId.length > MAX_CORRELATION_ID_LENGTH ||
      input.resourceType.length > MAX_RESOURCE_TYPE_LENGTH
    ) {
      return {
        success: false,
        error: "AUDIT_FIELD_TOO_LONG"
      };
    }

    if (
      input.reason !== undefined &&
      input.reason.length > MAX_REASON_LENGTH
    ) {
      return {
        success: false,
        error: "AUDIT_REASON_TOO_LONG"
      };
    }

    if (!validateMetadata(input.metadata)) {
      return {
        success: false,
        error: "INVALID_AUDIT_METADATA"
      };
    }

    const occurredAt = this.clock.now();

    if (
      !(occurredAt instanceof Date) ||
      !Number.isFinite(occurredAt.getTime())
    ) {
      return {
        success: false,
        error: "INVALID_AUDIT_TIMESTAMP"
      };
    }

    const event: AgencyAuditEvent = {
      id: this.ids.generate(),
      eventType: input.eventType,
      outcome: input.outcome,
      actorId: input.actorId,
      correlationId: input.correlationId,
      resourceType: input.resourceType,
      occurredAt: occurredAt.toISOString(),

      ...(input.agencyId
        ? { agencyId: input.agencyId }
        : {}),

      ...(input.resourceId
        ? { resourceId: input.resourceId }
        : {}),

      ...(input.reason
        ? { reason: input.reason }
        : {}),

      ...(input.metadata
        ? { metadata: { ...input.metadata } }
        : {})
    };

    try {
      await this.repository.append(event);

      return {
        success: true,
        event
      };
    } catch {
      return {
        success: false,
        error: "AUDIT_PERSISTENCE_FAILURE"
      };
    }
  }

  async getAgencyHistory(
    agencyId: string,
    limit = 100
  ): Promise<AgencyAuditEvent[]> {
    if (!isNonEmptyString(agencyId)) {
      throw new Error("A valid agency ID is required.");
    }

    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 500
    ) {
      throw new Error("Audit history limit must be between 1 and 500.");
    }

    return this.repository.findByAgency(agencyId, limit);
  }

  async getCorrelationHistory(
    correlationId: string
  ): Promise<AgencyAuditEvent[]> {
    if (
      !isNonEmptyString(correlationId) ||
      correlationId.length > MAX_CORRELATION_ID_LENGTH
    ) {
      throw new Error("A valid correlation ID is required.");
    }

    return this.repository.findByCorrelationId(correlationId);
  }
}
