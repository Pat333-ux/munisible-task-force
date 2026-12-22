import type {
  AgencyAuditAnchor,
} from "./agency.audit.anchor";

import type {
  SignedAgencyAuditAnchor,
} from "./agency.audit.anchor.signer";

/**
 * External publication request.
 *
 * Only integrity metadata is transmitted.
 * No resident or case-level information belongs here.
 */
export interface AuditAnchorPublicationRequest {
  publicationId: string;
  anchorId: string;
  sequence: number;
  anchorHash: string;
  chainHeadHash: string;
  previousAnchorHash: string;
  signature: string;
  keyId: string;
  algorithm: "Ed25519";
  signedAt: string;
  idempotencyKey: string;
}

/**
 * Confirmation returned by an external provider.
 */
export interface AuditAnchorPublicationReceipt {
  provider: string;
  externalReference: string;
  publishedAt: string;
  anchorId: string;
  anchorHash: string;
}

/**
 * Provider adapter.
 *
 * Implementations may connect to:
 * - Independent timestamping services
 * - Public blockchain networks
 * - Immutable archival systems
 * - Independent verification repositories
 */
export interface AuditAnchorPublicationProvider {
  readonly providerName: string;

  publish(
    request: AuditAnchorPublicationRequest
  ): Promise<AuditAnchorPublicationReceipt>;

  findPublication?(
    idempotencyKey: string
  ): Promise<AuditAnchorPublicationReceipt | null>;
}

/**
 * Publication repository.
 *
 * Production implementations must enforce unique publication
 * identifiers and idempotency keys at the database level.
 */
export interface AuditAnchorPublicationRepository {
  insert(
    receipt: AuditAnchorPublicationReceipt
  ): Promise<void>;

  findByAnchorId(
    anchorId: string
  ): Promise<AuditAnchorPublicationReceipt | null>;

  findByExternalReference(
    externalReference: string
  ): Promise<AuditAnchorPublicationReceipt | null>;
}

export type AuditAnchorPublicationErrorCode =
  | "INVALID_ANCHOR"
  | "INVALID_SIGNATURE"
  | "PUBLICATION_ALREADY_EXISTS"
  | "PROVIDER_UNAVAILABLE"
  | "PROVIDER_RESPONSE_INVALID"
  | "PUBLICATION_PERSISTENCE_FAILURE"
  | "PUBLICATION_FAILED";

export class AuditAnchorPublicationError extends Error {
  constructor(
    public readonly code: AuditAnchorPublicationErrorCode,
    message: string
  ) {
    super(message);
    this.name = "AuditAnchorPublicationError";
  }
}

export interface AuditAnchorPublisherDependencies {
  provider: AuditAnchorPublicationProvider;
  repository: AuditAnchorPublicationRepository;

  signAnchor(
    anchor: AgencyAuditAnchor
  ): Promise<SignedAgencyAuditAnchor>;

  generatePublicationId(): string;

  now(): Date;
}

export interface AuditAnchorPublicationResult {
  success: boolean;
  receipt?: AuditAnchorPublicationReceipt;
  error?: {
    code: AuditAnchorPublicationErrorCode;
    message: string;
  };
}

/**
 * Publishes signed audit checkpoints to an independent provider.
 *
 * This service does not create or modify audit chain entries.
 * It publishes an already-created and signed checkpoint.
 */
export class AgencyAuditAnchorPublisher {
  constructor(
    private readonly dependencies:
      AuditAnchorPublisherDependencies
  ) {}

  async publishAnchor(
    anchor: AgencyAuditAnchor
  ): Promise<AuditAnchorPublicationResult> {
    try {
      this.validateAnchor(anchor);

      const existing =
        await this.dependencies.repository.findByAnchorId(
          anchor.id
        );

      if (existing) {
        throw new AuditAnchorPublicationError(
          "PUBLICATION_ALREADY_EXISTS",
          "This checkpoint has already been published"
        );
      }

      const signedAnchor =
        await this.dependencies.signAnchor(anchor);

      this.validateSignatureMetadata(
        anchor,
        signedAnchor
      );

      const idempotencyKey =
        `${anchor.id}:${anchor.anchorHash}`;

      const existingExternal =
        await this.dependencies.provider.findPublication?.(
          idempotencyKey
        );

      if (existingExternal) {
        this.validateReceipt(
          anchor,
          existingExternal
        );

        await this.dependencies.repository.insert(
          existingExternal
        );

        return {
          success: true,
          receipt: existingExternal,
        };
      }

      const request: AuditAnchorPublicationRequest = {
        publicationId:
          this.dependencies.generatePublicationId(),

        anchorId: anchor.id,
        sequence: anchor.sequence,
        anchorHash: anchor.anchorHash,
        chainHeadHash: anchor.chainHeadHash,
        previousAnchorHash: anchor.previousAnchorHash,

        signature: signedAnchor.signature,
        keyId: signedAnchor.keyId,
        algorithm: signedAnchor.algorithm,
        signedAt: signedAnchor.signedAt,

        idempotencyKey,
      };

      let receipt: AuditAnchorPublicationReceipt;

      try {
        receipt =
          await this.dependencies.provider.publish(
            request
          );
      } catch {
        throw new AuditAnchorPublicationError(
          "PROVIDER_UNAVAILABLE",
          "External checkpoint publication failed"
        );
      }

      this.validateReceipt(anchor, receipt);

      try {
        await this.dependencies.repository.insert(
          receipt
        );
      } catch {
        throw new AuditAnchorPublicationError(
          "PUBLICATION_PERSISTENCE_FAILURE",
          "External publication succeeded but local receipt persistence failed"
        );
      }

      return {
        success: true,
        receipt,
      };
    } catch (error) {
      if (error instanceof AuditAnchorPublicationError) {
        return {
          success: false,
          error: {
            code: error.code,
            message: error.message,
          },
        };
      }

      return {
        success: false,
        error: {
          code: "PUBLICATION_FAILED",
          message: "Checkpoint publication could not be completed",
        },
      };
    }
  }

  private validateAnchor(
    anchor: AgencyAuditAnchor
  ): void {
    if (
      !anchor ||
      typeof anchor.id !== "string" ||
      anchor.id.trim().length === 0 ||
      !Number.isSafeInteger(anchor.sequence) ||
      anchor.sequence < 1 ||
      !this.isHash(anchor.anchorHash) ||
      !this.isHash(anchor.chainHeadHash) ||
      !this.isHash(anchor.previousAnchorHash)
    ) {
      throw new AuditAnchorPublicationError(
        "INVALID_ANCHOR",
        "Audit checkpoint metadata is invalid"
      );
    }
  }

  private validateSignatureMetadata(
    anchor: AgencyAuditAnchor,
    signed: SignedAgencyAuditAnchor
  ): void {
    if (
      !signed ||
      signed.anchorId !== anchor.id ||
      signed.anchorHash !== anchor.anchorHash ||
      signed.algorithm !== "Ed25519" ||
      typeof signed.signature !== "string" ||
      signed.signature.length === 0 ||
      typeof signed.keyId !== "string" ||
      signed.keyId.length === 0 ||
      !Number.isFinite(Date.parse(signed.signedAt))
    ) {
      throw new AuditAnchorPublicationError(
        "INVALID_SIGNATURE",
        "Checkpoint signature metadata is invalid"
      );
    }
  }

  private validateReceipt(
    anchor: AgencyAuditAnchor,
    receipt: AuditAnchorPublicationReceipt
  ): void {
    if (
      !receipt ||
      receipt.anchorId !== anchor.id ||
      receipt.anchorHash !== anchor.anchorHash ||
      typeof receipt.provider !== "string" ||
      receipt.provider.trim().length === 0 ||
      typeof receipt.externalReference !== "string" ||
      receipt.externalReference.trim().length === 0 ||
      !Number.isFinite(Date.parse(receipt.publishedAt))
    ) {
      throw new AuditAnchorPublicationError(
        "PROVIDER_RESPONSE_INVALID",
        "External provider returned an invalid publication receipt"
      );
    }
  }

  private isHash(value: unknown): value is string {
    return (
      typeof value === "string" &&
      /^[a-f0-9]{64}$/.test(value)
    );
  }
}
