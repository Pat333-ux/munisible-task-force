
import { beforeEach, describe, expect, it } from "vitest";

import {
  createTestAgencyId,
  createTestAuditEventId,
  createTestCheckpointId,
  resetTestIdentifierSequence
} from "./test-identifiers";

describe("test identifier utilities", () => {
  beforeEach(() => {
    resetTestIdentifierSequence();
  });

  it("generates distinct agency identifiers", () => {
    const first = createTestAgencyId();
    const second = createTestAgencyId();

    expect(first).not.toBe(second);
    expect(first).toBe("test-agency-1");
    expect(second).toBe("test-agency-2");
  });

  it("generates distinct audit event identifiers", () => {
    const first = createTestAuditEventId();
    const second = createTestAuditEventId();

    expect(first).not.toBe(second);
    expect(first).toBe("test-audit-1");
    expect(second).toBe("test-audit-2");
  });

  it("generates distinct checkpoint identifiers", () => {
    const first = createTestCheckpointId();
    const second = createTestCheckpointId();

    expect(first).not.toBe(second);
    expect(first).toBe("test-checkpoint-1");
    expect(second).toBe("test-checkpoint-2");
  });

  it("uses one shared sequence across identifier types", () => {
    expect(createTestAgencyId()).toBe("test-agency-1");
    expect(createTestAuditEventId()).toBe("test-audit-2");
    expect(createTestCheckpointId()).toBe("test-checkpoint-3");
  });

  it("resets the sequence when requested", () => {
    createTestAgencyId();
    createTestAuditEventId();

    resetTestIdentifierSequence();

    expect(createTestCheckpointId()).toBe(
      "test-checkpoint-1"
    );
  });
});
