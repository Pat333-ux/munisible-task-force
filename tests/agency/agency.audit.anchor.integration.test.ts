import { describe, it, expect, vi, beforeEach } from "vitest";

import {
  AgencyAuditAnchorIntegration,
} from "../../src/agency/agency.audit.anchor.integration";

import type {
  AuditChainVerificationProvider,
  AuditCheckpointProvider,
} from "../../src/agency/agency.audit.anchor.integration";

import type {
  AgencyAuditAnchor,
} from "../../src/agency/agency.audit.anchor";

const HASH_A = "a".repeat(64);
const HASH_B = "b".repeat(64);

const anchor: AgencyAuditAnchor = {
  id: "anchor-001",
  sequence: 10,
  eventId: "event-010",
  chainHeadHash: HASH_A,
  previousAnchorHash: "0".repeat(64),
  anchorHash: HASH_B,
  createdAt: "2026-12-22T12:00:00.000Z",
  createdBy: "platform-admin-001",
};

describe("AgencyAuditAnchorIntegration", () => {
  let verify: ReturnType<typeof vi.fn>;
  let createCheckpoint: ReturnType<typeof vi.fn>;

  let verifier: AuditChainVerificationProvider;
  let checkpointService: AuditCheckpointProvider;

  let integration: AgencyAuditAnchorIntegration;

  beforeEach(() => {
    verify = vi.fn().mockResolvedValue({
      valid: true,
      verifiedEntries: 10,
    });

    createCheckpoint = vi.fn().mockResolvedValue({
      success: true,
      anchor,
    });

    verifier = { verify };
    checkpointService = { createCheckpoint };

    integration = new AgencyAuditAnchorIntegration({
      verifier,
      checkpointService,
    });
  });

  it("verifies the chain before creating a checkpoint", async () => {
    const result = await integration.verifyAndCreateCheckpoint();

    expect(verify).toHaveBeenCalledTimes(1);
    expect(createCheckpoint).toHaveBeenCalledTimes(1);
    expect(result.success).toBe(true);
    expect(result.verificationPassed).toBe(true);
  });

  it("returns the generated anchor", async () => {
    const result = await integration.verifyAndCreateCheckpoint();

    expect(result.anchor).toEqual(anchor);
  });

  it("returns the verified entry count", async () => {
    const result = await integration.verifyAndCreateCheckpoint();

    expect(result.verifiedEntries).toBe(10);
  });

  it("does not create a checkpoint when verification fails", async () => {
    verify.mockResolvedValue({
      valid: false,
      verifiedEntries: 5,
      reason: "Previous hash mismatch",
    });

    const result = await integration.verifyAndCreateCheckpoint();

    expect(result.success).toBe(false);
    expect(result.verificationPassed).toBe(false);
    expect(result.error).toBe("Previous hash mismatch");
    expect(createCheckpoint).not.toHaveBeenCalled();
  });

  it("returns a safe error when verification throws", async () => {
    verify.mockRejectedValue(
      new Error("Internal database credentials")
    );

    const result = await integration.verifyAndCreateCheckpoint();

    expect(result.success).toBe(false);
    expect(result.verificationPassed).toBe(false);
    expect(result.error).toBe(
      "Audit chain verification could not be completed"
    );
    expect(createCheckpoint).not.toHaveBeenCalled();
  });

  it("does not create a checkpoint for an invalid verification response", async () => {
    verify.mockResolvedValue(null);

    const result = await integration.verifyAndCreateCheckpoint();

    expect(result.success).toBe(false);
    expect(result.verificationPassed).toBe(false);
    expect(createCheckpoint).not.toHaveBeenCalled();
  });

  it("returns a safe error when checkpoint creation throws", async () => {
    createCheckpoint.mockRejectedValue(
      new Error("Internal storage details")
    );

    const result = await integration.verifyAndCreateCheckpoint();

    expect(result.success).toBe(false);
    expect(result.verificationPassed).toBe(true);
    expect(result.error).toBe("Audit checkpoint creation failed");
  });

  it("returns a failure when checkpoint creation is unsuccessful", async () => {
    createCheckpoint.mockResolvedValue({
      success: false,
      error: "Checkpoint rejected",
    });

    const result = await integration.verifyAndCreateCheckpoint();

    expect(result.success).toBe(false);
    expect(result.verificationPassed).toBe(true);
    expect(result.error).toBe("Checkpoint rejected");
  });

  it("rejects a successful response without an anchor", async () => {
    createCheckpoint.mockResolvedValue({
      success: true,
    });

    const result = await integration.verifyAndCreateCheckpoint();

    expect(result.success).toBe(false);
    expect(result.error).toBe("Audit checkpoint creation failed");
  });

  it("shares a concurrent in-flight operation", async () => {
    let resolveVerification!: (value: {
      valid: boolean;
      verifiedEntries: number;
    }) => void;

    verify.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveVerification = resolve;
        })
    );

    const first = integration.verifyAndCreateCheckpoint();
    const second = integration.verifyAndCreateCheckpoint();

    expect(verify).toHaveBeenCalledTimes(1);
    expect(createCheckpoint).not.toHaveBeenCalled();

    resolveVerification({
      valid: true,
      verifiedEntries: 10,
    });

    const [firstResult, secondResult] = await Promise.all([
      first,
      second,
    ]);

    expect(firstResult).toEqual(secondResult);
    expect(createCheckpoint).toHaveBeenCalledTimes(1);
  });

  it("allows a later operation after an earlier operation completes", async () => {
    await integration.verifyAndCreateCheckpoint();
    await integration.verifyAndCreateCheckpoint();

    expect(verify).toHaveBeenCalledTimes(2);
    expect(createCheckpoint).toHaveBeenCalledTimes(2);
  });

  it("does not leak internal exception messages", async () => {
    verify.mockRejectedValue(
      new Error("SECRET_DATABASE_PASSWORD")
    );

    const result = await integration.verifyAndCreateCheckpoint();

    expect(JSON.stringify(result)).not.toContain(
      "SECRET_DATABASE_PASSWORD"
    );
  });
});
