
import type {
  AgencyAuditEvent,
  AgencyAuditRepository
} from "./agency.audit";

export interface AgencyAuditStorage {
  insert(event: AgencyAuditEvent): Promise<void>;

  findOne(
    eventId: string
  ): Promise<AgencyAuditEvent | null>;

  findManyByAgency(
    agencyId: string,
    limit: number
  ): Promise<AgencyAuditEvent[]>;

  findManyByCorrelationId(
    correlationId: string
  ): Promise<AgencyAuditEvent[]>;

  findAll(): Promise<AgencyAuditEvent[]>;
}

export class AgencyAuditDuplicateEventError extends Error {
  constructor() {
    super("An audit event with this identifier already exists.");
    this.name = "AgencyAuditDuplicateEventError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class AgencyAuditStorageError extends Error {
  constructor(cause?: unknown) {
    super("The agency audit storage operation failed.");
    this.name = "AgencyAuditStorageError";
    Object.setPrototypeOf(this, new.target.prototype);

    if (cause !== undefined) {
      Object.defineProperty(this, "cause", {
        value: cause,
        enumerable: false
      });
    }
  }
}

function cloneEvent(
  event: AgencyAuditEvent
): AgencyAuditEvent {
  return structuredClone(event);
}

function validateEvent(
  event: AgencyAuditEvent
): void {
  if (
    !event.id?.trim() ||
    !event.actorId?.trim() ||
    !event.correlationId?.trim() ||
    !event.resourceType?.trim() ||
    !event.eventType ||
    !event.outcome
  ) {
    throw new Error("Invalid agency audit event.");
  }

  const occurredAt = new Date(event.occurredAt);

  if (!Number.isFinite(occurredAt.getTime())) {
    throw new Error("Invalid agency audit timestamp.");
  }

  if (
    event.metadata &&
    (
      typeof event.metadata !== "object" ||
      Array.isArray(event.metadata)
    )
  ) {
    throw new Error("Invalid agency audit metadata.");
  }
}

/**
 * Persistent adapter implementation.
 *
 * The underlying storage adapter is responsible for durable writes,
 * database uniqueness constraints, transactions, and access controls.
 *
 * This class intentionally exposes no update or delete operations.
 */
export class PersistentAgencyAuditRepository
implements AgencyAuditRepository {
  constructor(
    private readonly storage: AgencyAuditStorage
  ) {}

  async append(event: AgencyAuditEvent): Promise<void> {
    try {
      validateEvent(event);

      const existing = await this.storage.findOne(event.id);

      if (existing) {
        throw new AgencyAuditDuplicateEventError();
      }

      await this.storage.insert(cloneEvent(event));
    } catch (error) {
      if (
        error instanceof AgencyAuditDuplicateEventError
      ) {
        throw error;
      }

      throw new AgencyAuditStorageError(error);
    }
  }

  async findById(
    eventId: string
  ): Promise<AgencyAuditEvent | null> {
    try {
      const event = await this.storage.findOne(eventId);

      return event ? cloneEvent(event) : null;
    } catch (error) {
      throw new AgencyAuditStorageError(error);
    }
  }

  async findByAgency(
    agencyId: string,
    limit: number
  ): Promise<AgencyAuditEvent[]> {
    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 500
    ) {
      throw new Error("Invalid agency audit history limit.");
    }

    try {
      const events = await this.storage.findManyByAgency(
        agencyId,
        limit
      );

      return events.map(cloneEvent);
    } catch (error) {
      throw new AgencyAuditStorageError(error);
    }
  }

  async findByCorrelationId(
    correlationId: string
  ): Promise<AgencyAuditEvent[]> {
    if (!correlationId.trim()) {
      throw new Error("A correlation identifier is required.");
    }

    try {
      const events = await this.storage.findManyByCorrelationId(
        correlationId
      );

      return events.map(cloneEvent);
    } catch (error) {
      throw new AgencyAuditStorageError(error);
    }
  }
}

/**
 * In-memory storage adapter for tests and local development.
 *
 * This is not durable storage and must not be used as the
 * production audit database.
 */
export class InMemoryAgencyAuditStorage
implements AgencyAuditStorage {
  private readonly events = new Map<string, AgencyAuditEvent>();

  async insert(event: AgencyAuditEvent): Promise<void> {
    if (this.events.has(event.id)) {
      throw new AgencyAuditDuplicateEventError();
    }

    this.events.set(event.id, cloneEvent(event));
  }

  async findOne(
    eventId: string
  ): Promise<AgencyAuditEvent | null> {
    const event = this.events.get(eventId);

    return event ? cloneEvent(event) : null;
  }

  async findManyByAgency(
    agencyId: string,
    limit: number
  ): Promise<AgencyAuditEvent[]> {
    return Array.from(this.events.values())
      .filter((event) => event.agencyId === agencyId)
      .slice()
      .sort((a, b) =>
        a.occurredAt.localeCompare(b.occurredAt)
      )
      .slice(0, limit)
      .map(cloneEvent);
  }

  async findManyByCorrelationId(
    correlationId: string
  ): Promise<AgencyAuditEvent[]> {
    return Array.from(this.events.values())
      .filter(
        (event) => event.correlationId === correlationId
      )
      .slice()
      .sort((a, b) =>
        a.occurredAt.localeCompare(b.occurredAt)
      )
      .map(cloneEvent);
  }

  async findAll(): Promise<AgencyAuditEvent[]> {
    return Array.from(this.events.values()).map(cloneEvent);
  }

  async clearForTesting(): Promise<void> {
    this.events.clear();
  }
}
