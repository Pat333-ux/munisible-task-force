import { createHash } from "node:crypto";

import type { AgencyAuditEvent } from "./agency.audit";

export interface AgencyAuditChainEntry {
  sequence: number;
  eventId: string;
  previousHash: string;
  eventHash: string;
  timestamp: string;
}

export interface AgencyAuditChainResult {
  success: boolean;
  entry?: AgencyAuditChainEntry;
  error?: string;
}

export interface AgencyAuditChainVerification {
  valid: boolean;
  verifiedEntries: number;
  failedSequence?: number;
  reason?: string;
}

export interface AgencyAuditChainRepository {
  append(entry: AgencyAuditChainEntry): Promise<void>;
  findAll(): Promise<AgencyAuditChainEntry[]>;
  findBySequence(sequence: number): Promise<AgencyAuditChainEntry | null>;
}

export const GENESIS_HASH = "0".repeat(64);

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function canonicalizeEvent(event: AgencyAuditEvent): string {
  return JSON.stringify({
    id: event.id,
    eventType: event.eventType,
    outcome: event.outcome,
    agencyId: event.agencyId ?? null,
    actorId: event.actorId,
    timestamp: event.timestamp,
    correlationId: event.correlationId,
    resourceType: event.resourceType,
    resourceId: event.resourceId ?? null,
    reason: event.reason ?? null,
    metadata: event.metadata ?? {},
  });
}

export function calculateAgencyAuditEventHash(
  event: AgencyAuditEvent,
  previousHash: string,
  sequence: number
): string {
  if (!/^[a-f0-9]{64}$/.test(previousHash)) {
    throw new Error("Invalid previous audit hash");
  }

  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    throw new Error("Invalid audit sequence");
  }

  const payload = JSON.stringify({
    sequence,
    previousHash,
    event: canonicalizeEvent(event),
  });

  return sha256(payload);
}

export class AgencyAuditChainService {
  constructor(
    private readonly repository: AgencyAuditChainRepository,
    private readonly clock: () => Date = () => new Date()
  ) {}

  async appendEvent(
    event: AgencyAuditEvent
  ): Promise<AgencyAuditChainResult> {
    try {
      if (!event.id || !event.timestamp || !event.actorId) {
        return {
          success: false,
          error: "Audit event is missing required fields",
        };
      }

      const entries = await this.repository.findAll();

      const previous = entries.length
        ? [...entries].sort((a, b) => b.sequence - a.sequence)[0]
        : undefined;

      const sequence = previous ? previous.sequence + 1 : 1;
      const previousHash = previous?.eventHash ?? GENESIS_HASH;

      const entry: AgencyAuditChainEntry = {
        sequence,
        eventId: event.id,
        previousHash,
        eventHash: calculateAgencyAuditEventHash(
          event,
          previousHash,
          sequence
        ),
        timestamp: this.clock().toISOString(),
      };

      await this.repository.append(entry);

      return {
        success: true,
        entry,
      };
    } catch {
      return {
        success: false,
        error: "Unable to append audit chain entry",
      };
    }
  }

  async verifyChain(): Promise<AgencyAuditChainVerification> {
    try {
      const entries = [...(await this.repository.findAll())].sort(
        (a, b) => a.sequence - b.sequence
      );

      let expectedPreviousHash = GENESIS_HASH;
      let expectedSequence = 1;

      for (const entry of entries) {
        if (entry.sequence !== expectedSequence) {
          return {
            valid: false,
            verifiedEntries: expectedSequence - 1,
            failedSequence: entry.sequence,
            reason: "Audit sequence gap or ordering violation",
          };
        }

        if (entry.previousHash !== expectedPreviousHash) {
          return {
            valid: false,
            verifiedEntries: expectedSequence - 1,
            failedSequence: entry.sequence,
            reason: "Previous hash does not match",
          };
        }

        const event = await this.findEventForEntry(entry);

        if (!event) {
          return {
            valid: false,
            verifiedEntries: expectedSequence - 1,
            failedSequence: entry.sequence,
            reason: "Original audit event is unavailable",
          };
        }

        const calculatedHash = calculateAgencyAuditEventHash(
          event,
          entry.previousHash,
          entry.sequence
        );

        if (calculatedHash !== entry.eventHash) {
          return {
            valid: false,
            verifiedEntries: expectedSequence - 1,
            failedSequence: entry.sequence,
            reason: "Audit event hash mismatch",
          };
        }

        expectedPreviousHash = entry.eventHash;
        expectedSequence += 1;
      }

      return {
        valid: true,
        verifiedEntries: entries.length,
      };
    } catch {
      return {
        valid: false,
        verifiedEntries: 0,
        reason: "Audit chain verification failed",
      };
    }
  }

  private async findEventForEntry(
    entry: AgencyAuditChainEntry
  ): Promise<AgencyAuditEvent | null> {
    if (!this.eventLookup) {
      return null;
    }

    return this.eventLookup(entry.eventId);
  }

  private eventLookup?: (
    eventId: string
  ) => Promise<AgencyAuditEvent | null>;

  setEventLookup(
    lookup: (eventId: string) => Promise<AgencyAuditEvent | null>
  ): void {
    this.eventLookup = lookup;
  }
}
