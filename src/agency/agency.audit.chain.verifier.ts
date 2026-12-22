import {
  GENESIS_HASH,
  calculateAgencyAuditEventHash,
} from "./agency.audit.chain";

import type {
  AgencyAuditChainEntry,
  AgencyAuditChainRepository,
  AgencyAuditChainVerification,
} from "./agency.audit.chain";

import type { AgencyAuditRepository } from "./agency.audit";

export interface AgencyAuditVerificationOptions {
  expectedGenesisHash?: string;
  maximumEntries?: number;
}

export interface AgencyAuditVerificationReport {
  valid: boolean;
  verifiedEntries: number;
  totalEntries: number;
  startedAt: string;
  completedAt: string;
  failedSequence?: number;
  failedEventId?: string;
  reason?: string;
}

export interface AgencyAuditChainVerifier {
  verify(): Promise<AgencyAuditVerificationReport>;
}

function isValidEntry(
  entry: AgencyAuditChainEntry
): boolean {
  return (
    Number.isSafeInteger(entry.sequence) &&
    entry.sequence >= 1 &&
    typeof entry.eventId === "string" &&
    entry.eventId.trim().length > 0 &&
    /^[a-f0-9]{64}$/.test(entry.previousHash) &&
    /^[a-f0-9]{64}$/.test(entry.eventHash) &&
    Number.isFinite(Date.parse(entry.timestamp))
  );
}

export class IndependentAgencyAuditChainVerifier
  implements AgencyAuditChainVerifier
{
  constructor(
    private readonly chainRepository: AgencyAuditChainRepository,
    private readonly eventRepository: AgencyAuditRepository,
    private readonly clock: () => Date = () => new Date(),
    private readonly options: AgencyAuditVerificationOptions = {}
  ) {}

  async verify(): Promise<AgencyAuditVerificationReport> {
    const startedAt = this.clock().toISOString();

    try {
      const entries = await this.chainRepository.findAll();

      const maximumEntries = this.options.maximumEntries ?? 100_000;

      if (
        !Number.isSafeInteger(maximumEntries) ||
        maximumEntries < 1
      ) {
        return this.failure(
          startedAt,
          entries.length,
          0,
          "Invalid verification entry limit"
        );
      }

      if (entries.length > maximumEntries) {
        return this.failure(
          startedAt,
          entries.length,
          0,
          "Verification entry limit exceeded"
        );
      }

      const sortedEntries = [...entries].sort(
        (a, b) => a.sequence - b.sequence
      );

      const expectedGenesisHash =
        this.options.expectedGenesisHash ?? GENESIS_HASH;

      if (!/^[a-f0-9]{64}$/.test(expectedGenesisHash)) {
        return this.failure(
          startedAt,
          entries.length,
          0,
          "Invalid expected genesis hash"
        );
      }

      let previousHash = expectedGenesisHash;
      let expectedSequence = 1;

      for (const entry of sortedEntries) {
        if (!isValidEntry(entry)) {
          return this.failure(
            startedAt,
            entries.length,
            expectedSequence - 1,
            "Invalid audit chain entry",
            entry.sequence,
            entry.eventId
          );
        }

        if (entry.sequence !== expectedSequence) {
          return this.failure(
            startedAt,
            entries.length,
            expectedSequence - 1,
            "Audit sequence gap or ordering violation",
            entry.sequence,
            entry.eventId
          );
        }

        if (entry.previousHash !== previousHash) {
          return this.failure(
            startedAt,
            entries.length,
            expectedSequence - 1,
            "Previous hash does not match",
            entry.sequence,
            entry.eventId
          );
        }

        const event = await this.eventRepository.findById(
          entry.eventId
        );

        if (!event) {
          return this.failure(
            startedAt,
            entries.length,
            expectedSequence - 1,
            "Original audit event is unavailable",
            entry.sequence,
            entry.eventId
          );
        }

        const calculatedHash = calculateAgencyAuditEventHash(
          event,
          entry.previousHash,
          entry.sequence
        );

        if (calculatedHash !== entry.eventHash) {
          return this.failure(
            startedAt,
            entries.length,
            expectedSequence - 1,
            "Audit event hash mismatch",
            entry.sequence,
            entry.eventId
          );
        }

        previousHash = entry.eventHash;
        expectedSequence += 1;
      }

      return {
        valid: true,
        verifiedEntries: sortedEntries.length,
        totalEntries: entries.length,
        startedAt,
        completedAt: this.clock().toISOString(),
      };
    } catch {
      return this.failure(
        startedAt,
        0,
        0,
        "Audit chain verification could not be completed"
      );
    }
  }

  private failure(
    startedAt: string,
    totalEntries: number,
    verifiedEntries: number,
    reason: string,
    failedSequence?: number,
    failedEventId?: string
  ): AgencyAuditVerificationReport {
    return {
      valid: false,
      verifiedEntries,
      totalEntries,
      startedAt,
      completedAt: this.clock().toISOString(),
      failedSequence,
      failedEventId,
      reason,
    };
  }
}
