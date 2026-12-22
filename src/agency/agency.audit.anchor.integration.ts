/**
 * Agency Audit Anchor Integration
 *
 * Coordinates independent audit-chain verification with checkpoint
 * creation. A checkpoint is not created when chain verification fails.
 *
 * This integration does not replace database transactions, distributed
 * locks, or external checkpoint signing.
 */

import type {
  AgencyAuditAnchor,
} from "./agency.audit.anchor";

export interface AuditChainVerificationResult {
  valid: boolean;
  verifiedEntries?: number;
  reason?: string;
}

export interface AuditCheckpointCreationResult {
  success: boolean;
  anchor?: AgencyAuditAnchor;
  error?: string;
}

export interface AuditChainVerificationProvider {
  verify(): Promise<AuditChainVerificationResult>;
}

export interface AuditCheckpointProvider {
  createCheckpoint(): Promise<AuditCheckpointCreationResult>;
}

export interface AuditAnchorIntegrationResult {
  success: boolean;
  verificationPassed: boolean;
  anchor?: AgencyAuditAnchor;
  verifiedEntries?: number;
  error?: string;
}

export interface AgencyAuditAnchorIntegrationDependencies {
  verifier: AuditChainVerificationProvider;
  checkpointService: AuditCheckpointProvider;
}

export class AgencyAuditAnchorIntegration {
  private inFlight:
    | Promise<AuditAnchorIntegrationResult>
    | null = null;

  constructor(
    private readonly dependencies:
      AgencyAuditAnchorIntegrationDependencies
  ) {}

  /**
   * Verify the audit chain before creating a checkpoint.
   *
   * Concurrent calls through this instance share one operation,
   * preventing duplicate checkpoint attempts from this process.
   */
  async verifyAndCreateCheckpoint():
    Promise<AuditAnchorIntegrationResult> {
    if (this.inFlight) {
      return this.inFlight;
    }

    const operation = this.executeCheckpoint();

    this.inFlight = operation;

    try {
      return await operation;
    } finally {
      if (this.inFlight === operation) {
        this.inFlight = null;
      }
    }
  }

  private async executeCheckpoint():
    Promise<AuditAnchorIntegrationResult> {
    let verification: AuditChainVerificationResult;

    try {
      verification = await this.dependencies.verifier.verify();
    } catch {
      return {
        success: false,
        verificationPassed: false,
        error: "Audit chain verification could not be completed",
      };
    }

    if (!verification || verification.valid !== true) {
      return {
        success: false,
        verificationPassed: false,
        verifiedEntries: verification?.verifiedEntries,
        error:
          verification?.reason ||
          "Audit chain integrity verification failed",
      };
    }

    let checkpoint: AuditCheckpointCreationResult;

    try {
      checkpoint =
        await this.dependencies.checkpointService.createCheckpoint();
    } catch {
      return {
        success: false,
        verificationPassed: true,
        verifiedEntries: verification.verifiedEntries,
        error: "Audit checkpoint creation failed",
      };
    }

    if (!checkpoint || checkpoint.success !== true || !checkpoint.anchor) {
      return {
        success: false,
        verificationPassed: true,
        verifiedEntries: verification.verifiedEntries,
        error:
          checkpoint?.error ||
          "Audit checkpoint creation failed",
      };
    }

    return {
      success: true,
      verificationPassed: true,
      anchor: checkpoint.anchor,
      verifiedEntries: verification.verifiedEntries,
    };
  }
}
