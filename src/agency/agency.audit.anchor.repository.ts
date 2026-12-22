import type {
  AgencyAuditAnchor,
  AgencyAuditAnchorRepository,
} from "./agency.audit.anchor";

export class DuplicateAuditAnchorError extends Error {
  constructor(id: string) {
    super(`Audit anchor ${id} already exists`);
    this.name = "DuplicateAuditAnchorError";
  }
}

export class DuplicateAuditAnchorSequenceError extends Error {
  constructor(sequence: number) {
    super(`Audit anchor sequence ${sequence} already exists`);
    this.name = "DuplicateAuditAnchorSequenceError";
  }
}

export class AuditAnchorStorageError extends Error {
  constructor(message = "Audit anchor storage operation failed") {
    super(message);
    this.name = "AuditAnchorStorageError";
  }
}

export interface AuditAnchorStorage {
  insert(anchor: AgencyAuditAnchor): Promise<void>;
  findOneById(id: string): Promise<AgencyAuditAnchor | null>;
  findOneBySequence(
    sequence: number
  ): Promise<AgencyAuditAnchor | null>;
  findLatest(): Promise<AgencyAuditAnchor | null>;
  findAllOrdered(): Promise<AgencyAuditAnchor[]>;
}

function cloneAnchor(
  anchor: AgencyAuditAnchor
): AgencyAuditAnchor {
  return structuredClone(anchor);
}

function validateAnchor(anchor: AgencyAuditAnchor): void {
  if (!anchor || typeof anchor !== "object") {
    throw new AuditAnchorStorageError("Invalid audit anchor");
  }

  if (!anchor.id || !anchor.id.trim()) {
    throw new AuditAnchorStorageError("Missing anchor identifier");
  }

  if (
    !Number.isSafeInteger(anchor.sequence) ||
    anchor.sequence < 1
  ) {
    throw new AuditAnchorStorageError("Invalid anchor sequence");
  }

  if (!anchor.eventId || !anchor.eventId.trim()) {
    throw new AuditAnchorStorageError("Missing event identifier");
  }

  if (!/^[a-f0-9]{64}$/.test(anchor.chainHeadHash)) {
    throw new AuditAnchorStorageError("Invalid chain head hash");
  }

  if (!/^[a-f0-9]{64}$/.test(anchor.previousAnchorHash)) {
    throw new AuditAnchorStorageError("Invalid previous anchor hash");
  }

  if (!/^[a-f0-9]{64}$/.test(anchor.anchorHash)) {
    throw new AuditAnchorStorageError("Invalid anchor hash");
  }

  if (!Number.isFinite(Date.parse(anchor.createdAt))) {
    throw new AuditAnchorStorageError("Invalid anchor timestamp");
  }

  if (!anchor.createdBy || !anchor.createdBy.trim()) {
    throw new AuditAnchorStorageError("Missing anchor creator");
  }
}

export class PersistentAgencyAuditAnchorRepository
  implements AgencyAuditAnchorRepository
{
  constructor(private readonly storage: AuditAnchorStorage) {}

  async append(anchor: AgencyAuditAnchor): Promise<void> {
    validateAnchor(anchor);

    try {
      const existingId = await this.storage.findOneById(anchor.id);

      if (existingId) {
        throw new DuplicateAuditAnchorError(anchor.id);
      }

      const existingSequence = await this.storage.findOneBySequence(
        anchor.sequence
      );

      if (existingSequence) {
        throw new DuplicateAuditAnchorSequenceError(anchor.sequence);
      }

      await this.storage.insert(cloneAnchor(anchor));
    } catch (error) {
      if (
        error instanceof DuplicateAuditAnchorError ||
        error instanceof DuplicateAuditAnchorSequenceError
      ) {
        throw error;
      }

      throw new AuditAnchorStorageError();
    }
  }

  async findAll(): Promise<AgencyAuditAnchor[]> {
    try {
      const anchors = await this.storage.findAllOrdered();

      return anchors.map(cloneAnchor);
    } catch {
      throw new AuditAnchorStorageError();
    }
  }

  async findLatest(): Promise<AgencyAuditAnchor | null> {
    try {
      const anchor = await this.storage.findLatest();

      return anchor ? cloneAnchor(anchor) : null;
    } catch {
      throw new AuditAnchorStorageError();
    }
  }
}

/**
 * Test-only implementation.
 *
 * Production deployments must provide durable storage with atomic
 * uniqueness constraints and transactional checkpoint ordering.
 */
export class InMemoryAuditAnchorStorage
  implements AuditAnchorStorage
{
  private readonly anchorsById = new Map<string, AgencyAuditAnchor>();

  private readonly idBySequence = new Map<number, string>();

  async insert(anchor: AgencyAuditAnchor): Promise<void> {
    validateAnchor(anchor);

    if (this.anchorsById.has(anchor.id)) {
      throw new DuplicateAuditAnchorError(anchor.id);
    }

    if (this.idBySequence.has(anchor.sequence)) {
      throw new DuplicateAuditAnchorSequenceError(anchor.sequence);
    }

    this.anchorsById.set(anchor.id, cloneAnchor(anchor));
    this.idBySequence.set(anchor.sequence, anchor.id);
  }

  async findOneById(id: string): Promise<AgencyAuditAnchor | null> {
    const anchor = this.anchorsById.get(id);

    return anchor ? cloneAnchor(anchor) : null;
  }

  async findOneBySequence(
    sequence: number
  ): Promise<AgencyAuditAnchor | null> {
    const id = this.idBySequence.get(sequence);

    if (!id) {
      return null;
    }

    return this.findOneById(id);
  }

  async findLatest(): Promise<AgencyAuditAnchor | null> {
    const anchors = await this.findAllOrdered();

    return anchors.length
      ? anchors[anchors.length - 1]
      : null;
  }

  async findAllOrdered(): Promise<AgencyAuditAnchor[]> {
    return [...this.anchorsById.values()]
      .sort((a, b) => a.sequence - b.sequence)
      .map(cloneAnchor);
  }

  clearForTesting(): void {
    this.anchorsById.clear();
    this.idBySequence.clear();
  }
}
