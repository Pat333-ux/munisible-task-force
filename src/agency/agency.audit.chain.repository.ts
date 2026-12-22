import type {
  AgencyAuditChainEntry,
  AgencyAuditChainRepository,
} from "./agency.audit.chain";

export class AuditChainDuplicateSequenceError extends Error {
  constructor(sequence: number) {
    super(`Audit chain sequence ${sequence} already exists`);
    this.name = "AuditChainDuplicateSequenceError";
  }
}

export class AuditChainDuplicateEventError extends Error {
  constructor(eventId: string) {
    super(`Audit event ${eventId} is already anchored`);
    this.name = "AuditChainDuplicateEventError";
  }
}

export class AuditChainStorageError extends Error {
  constructor(message = "Audit chain storage operation failed") {
    super(message);
    this.name = "AuditChainStorageError";
  }
}

export interface AuditChainStorage {
  insert(entry: AgencyAuditChainEntry): Promise<void>;
  findOneBySequence(
    sequence: number
  ): Promise<AgencyAuditChainEntry | null>;
  findOneByEventId(
    eventId: string
  ): Promise<AgencyAuditChainEntry | null>;
  findAllOrdered(): Promise<AgencyAuditChainEntry[]>;
}

function cloneEntry(
  entry: AgencyAuditChainEntry
): AgencyAuditChainEntry {
  return structuredClone(entry);
}

function validateEntry(entry: AgencyAuditChainEntry): void {
  if (!entry || typeof entry !== "object") {
    throw new AuditChainStorageError("Invalid audit chain entry");
  }

  if (!Number.isSafeInteger(entry.sequence) || entry.sequence < 1) {
    throw new AuditChainStorageError("Invalid audit chain sequence");
  }

  if (!entry.eventId || entry.eventId.trim().length === 0) {
    throw new AuditChainStorageError("Missing audit event identifier");
  }

  if (!/^[a-f0-9]{64}$/.test(entry.previousHash)) {
    throw new AuditChainStorageError("Invalid previous audit hash");
  }

  if (!/^[a-f0-9]{64}$/.test(entry.eventHash)) {
    throw new AuditChainStorageError("Invalid audit event hash");
  }

  if (!Number.isFinite(Date.parse(entry.timestamp))) {
    throw new AuditChainStorageError("Invalid audit chain timestamp");
  }
}

export class PersistentAgencyAuditChainRepository
  implements AgencyAuditChainRepository
{
  constructor(private readonly storage: AuditChainStorage) {}

  async append(entry: AgencyAuditChainEntry): Promise<void> {
    validateEntry(entry);

    try {
      const existingSequence = await this.storage.findOneBySequence(
        entry.sequence
      );

      if (existingSequence) {
        throw new AuditChainDuplicateSequenceError(entry.sequence);
      }

      const existingEvent = await this.storage.findOneByEventId(
        entry.eventId
      );

      if (existingEvent) {
        throw new AuditChainDuplicateEventError(entry.eventId);
      }

      await this.storage.insert(cloneEntry(entry));
    } catch (error) {
      if (
        error instanceof AuditChainDuplicateSequenceError ||
        error instanceof AuditChainDuplicateEventError
      ) {
        throw error;
      }

      throw new AuditChainStorageError();
    }
  }

  async findAll(): Promise<AgencyAuditChainEntry[]> {
    try {
      const entries = await this.storage.findAllOrdered();

      return entries.map(cloneEntry);
    } catch {
      throw new AuditChainStorageError();
    }
  }

  async findBySequence(
    sequence: number
  ): Promise<AgencyAuditChainEntry | null> {
    if (!Number.isSafeInteger(sequence) || sequence < 1) {
      throw new AuditChainStorageError("Invalid sequence lookup");
    }

    try {
      const entry = await this.storage.findOneBySequence(sequence);

      return entry ? cloneEntry(entry) : null;
    } catch {
      throw new AuditChainStorageError();
    }
  }
}

/**
 * Test-only storage implementation.
 *
 * Production deployments must supply a durable database adapter
 * with atomic uniqueness constraints for sequence and event ID.
 */
export class InMemoryAuditChainStorage implements AuditChainStorage {
  private readonly entriesBySequence = new Map<
    number,
    AgencyAuditChainEntry
  >();

  private readonly sequenceByEventId = new Map<string, number>();

  async insert(entry: AgencyAuditChainEntry): Promise<void> {
    validateEntry(entry);

    if (this.entriesBySequence.has(entry.sequence)) {
      throw new AuditChainDuplicateSequenceError(entry.sequence);
    }

    if (this.sequenceByEventId.has(entry.eventId)) {
      throw new AuditChainDuplicateEventError(entry.eventId);
    }

    this.entriesBySequence.set(entry.sequence, cloneEntry(entry));
    this.sequenceByEventId.set(entry.eventId, entry.sequence);
  }

  async findOneBySequence(
    sequence: number
  ): Promise<AgencyAuditChainEntry | null> {
    const entry = this.entriesBySequence.get(sequence);

    return entry ? cloneEntry(entry) : null;
  }

  async findOneByEventId(
    eventId: string
  ): Promise<AgencyAuditChainEntry | null> {
    const sequence = this.sequenceByEventId.get(eventId);

    if (sequence === undefined) {
      return null;
    }

    return this.findOneBySequence(sequence);
  }

  async findAllOrdered(): Promise<AgencyAuditChainEntry[]> {
    return [...this.entriesBySequence.values()]
      .sort((a, b) => a.sequence - b.sequence)
      .map(cloneEntry);
  }

  clearForTesting(): void {
    this.entriesBySequence.clear();
    this.sequenceByEventId.clear();
  }
}
