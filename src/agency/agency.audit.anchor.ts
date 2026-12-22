import { createHash } from "node:crypto";

import type {
  AgencyAuditChainEntry,
  AgencyAuditChainRepository,
} from "./agency.audit.chain";

export interface AgencyAuditAnchor {
  id: string;
  sequence: number;
  eventId: string;
  chainHeadHash: string;
  previousAnchorHash: string;
  anchorHash: string;
  createdAt: string;
  createdBy: string;
  externalReference?: string;
}

export interface AgencyAuditAnchorRepository {
  append(anchor: AgencyAuditAnchor): Promise<void>;
  findAll(): Promise<AgencyAuditAnchor[]>;
  findLatest(): Promise<AgencyAuditAnchor | null>;
}

export interface AgencyAuditAnchorResult {
  success: boolean;
  anchor?: AgencyAuditAnchor;
  error?: string;
}

export interface AgencyAuditAnchorVerification {
  valid: boolean;
  verifiedAnchors: number;
  failedAnchorId?: string;
  reason?: string;
}

export interface AgencyAuditAnchorOptions {
  createdBy: string;
  idGenerator: () => string;
  clock?: () => Date;
}

export const ANCHOR_GENESIS_HASH = "0".repeat(64);

function sha256(value: string): string {
  return createHash("sha256")
    .update(value, "utf8")
    .digest("hex");
}

function canonicalizeAnchor(
  anchor: Omit<AgencyAuditAnchor, "anchorHash">
): string {
  return JSON.stringify({
    id: anchor.id,
    sequence: anchor.sequence,
    eventId: anchor.eventId,
    chainHeadHash: anchor.chainHeadHash,
    previousAnchorHash: anchor.previousAnchorHash,
    createdAt: anchor.createdAt,
    createdBy: anchor.createdBy,
    externalReference: anchor.externalReference ?? null,
  });
}

export function calculateAnchorHash(
  anchor: Omit<AgencyAuditAnchor, "anchorHash">
): string {
  return sha256(canonicalizeAnchor(anchor));
}

function isValidHash(value: string): boolean {
  return /^[a-f0-9]{64}$/.test(value);
}

export class AgencyAuditAnchorService {
  constructor(
    private readonly chainRepository: AgencyAuditChainRepository,
    private readonly anchorRepository: AgencyAuditAnchorRepository,
    private readonly options: AgencyAuditAnchorOptions
  ) {}

  async createCheckpoint(): Promise<AgencyAuditAnchorResult> {
    try {
      if (
        !this.options.createdBy ||
        !this.options.createdBy.trim()
      ) {
        return {
          success: false,
          error: "Anchor creator identity is required",
        };
      }

      const entries = await this.chainRepository.findAll();

      if (entries.length === 0) {
        return {
          success: false,
          error: "Cannot anchor an empty audit chain",
        };
      }

      const ordered = [...entries].sort(
        (a, b) => a.sequence - b.sequence
      );

      const head = ordered[ordered.length - 1];

      if (
        !head ||
        !Number.isSafeInteger(head.sequence) ||
        head.sequence < 1 ||
        !isValidHash(head.eventHash)
      ) {
        return {
          success: false,
          error: "Audit chain head is invalid",
        };
      }

      const previousAnchor =
        await this.anchorRepository.findLatest();

      const unsignedAnchor: Omit<
        AgencyAuditAnchor,
        "anchorHash"
      > = {
        id: this.options.idGenerator(),
        sequence: head.sequence,
        eventId: head.eventId,
        chainHeadHash: head.eventHash,
        previousAnchorHash:
          previousAnchor?.anchorHash ?? ANCHOR_GENESIS_HASH,
        createdAt: (
          this.options.clock ?? (() => new Date())
        )().toISOString(),
        createdBy: this.options.createdBy,
      };

      if (
        !unsignedAnchor.id ||
        !unsignedAnchor.id.trim() ||
        !isValidHash(unsignedAnchor.previousAnchorHash)
      ) {
        return {
          success: false,
          error: "Generated anchor metadata is invalid",
        };
      }

      const anchor: AgencyAuditAnchor = {
        ...unsignedAnchor,
        anchorHash: calculateAnchorHash(unsignedAnchor),
      };

      await this.anchorRepository.append(anchor);

      return {
        success: true,
        anchor,
      };
    } catch {
      return {
        success: false,
        error: "Unable to create audit checkpoint",
      };
    }
  }

  async verifyAnchors(): Promise<AgencyAuditAnchorVerification> {
    try {
      const anchors = await this.anchorRepository.findAll();

      const ordered = [...anchors].sort(
        (a, b) => a.sequence - b.sequence
      );

      let previousAnchorHash = ANCHOR_GENESIS_HASH;
      let previousSequence = 0;

      for (const anchor of ordered) {
        if (
          !anchor.id ||
          !isValidHash(anchor.chainHeadHash) ||
          !isValidHash(anchor.previousAnchorHash) ||
          !isValidHash(anchor.anchorHash) ||
          !Number.isSafeInteger(anchor.sequence) ||
          anchor.sequence < 1
        ) {
          return {
            valid: false,
            verifiedAnchors: previousSequence,
            failedAnchorId: anchor.id,
            reason: "Invalid anchor entry",
          };
        }

        if (anchor.sequence <= previousSequence) {
          return {
            valid: false,
            verifiedAnchors: previousSequence,
            failedAnchorId: anchor.id,
            reason: "Anchor sequence must increase",
          };
        }

        if (anchor.previousAnchorHash !== previousAnchorHash) {
          return {
            valid: false,
            verifiedAnchors: previousSequence,
            failedAnchorId: anchor.id,
            reason: "Previous anchor hash mismatch",
          };
        }

        const {
          anchorHash: _storedHash,
          ...unsignedAnchor
        } = anchor;

        const calculatedHash = calculateAnchorHash(unsignedAnchor);

        if (calculatedHash !== anchor.anchorHash) {
          return {
            valid: false,
            verifiedAnchors: previousSequence,
            failedAnchorId: anchor.id,
            reason: "Anchor hash mismatch",
          };
        }

        previousAnchorHash = anchor.anchorHash;
        previousSequence = anchor.sequence;
      }

      return {
        valid: true,
        verifiedAnchors: ordered.length,
      };
    } catch {
      return {
        valid: false,
        verifiedAnchors: 0,
        reason: "Anchor verification failed",
      };
    }
  }
}
