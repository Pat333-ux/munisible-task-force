
/**
 * Test identifier utilities.
 *
 * These identifiers are for automated test fixtures only.
 * They must never be used as production identifiers.
 */

let sequence = 0;

function nextSequence(): number {
  sequence += 1;
  return sequence;
}

export function createTestAgencyId(): string {
  return `test-agency-${nextSequence()}`;
}

export function createTestAuditEventId(): string {
  return `test-audit-${nextSequence()}`;
}

export function createTestCheckpointId(): string {
  return `test-checkpoint-${nextSequence()}`;
}

/**
 * Reset the sequence before a test that requires
 * deterministic identifiers.
 */
export function resetTestIdentifierSequence(): void {
  sequence = 0;
}
