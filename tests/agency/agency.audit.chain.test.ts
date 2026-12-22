import { describe, expect, it, vi } from "vitest";

import {
  AgencyAuditChainService,
  GENESIS_HASH,
  calculateAgencyAuditEventHash,
} from "../../src/agency/agency.audit.chain";

import type {
  AgencyAuditChainEntry,
  AgencyAuditChainRepository,
} from "../../src/agency/agency.audit.chain";

import type { AgencyAuditEvent } from "../../src/agency/agency.audit";

function createEvent(
  overrides: Partial<AgencyAuditEvent> = {}
): AgencyAuditEvent {
  return {
    id: "audit-event-001",
    eventType: "AGENCY_REGISTERED",
    outcome: "SUCCESS",
    agencyId: "agency-001",
    actorId: "user-001",
    timestamp: "2026-12-22T13:00:00.000Z",
    correlationId: "correlation-001",
    resourceType: "AGENCY",
    resourceId: "agency-001",
    reason: "Agency registration submitted",
    metadata: {
      source: "agency-registration",
      version: 1,
    },
    ...overrides,
  };
}

class InMemoryAuditChainRepository
  implements AgencyAuditChainRepository
{
  private entries = new Map<number, AgencyAuditChainEntry>();

  async append(entry: AgencyAuditChainEntry): Promise<void> {
    if (this.entries.has(entry.sequence)) {
      throw new Error("Duplicate audit sequence");
    }

    this.entries.set(entry.sequence, structuredClone(entry));
  }

  async findAll(): Promise<AgencyAuditChainEntry[]> {
    return structuredClone(
      [...this.entries.values()].sort(
        (a, b) => a.sequence - b.sequence
      )
    );
  }

  async findBySequence(
    sequence: number
  ): Promise<AgencyAuditChainEntry | null> {
    const entry = this.entries.get(sequence);
    return entry ? structuredClone(entry) : null;
  }

  tamperForTesting(
    sequence: number,
    changes: Partial<AgencyAuditChainEntry>
  ): void {
    const existing = this.entries.get(sequence);

    if (!existing) {
      throw new Error("Entry not found");
    }

    this.entries.set(sequence, {
      ...existing,
      ...changes,
    });
  }

  clearForTesting(): void {
    this.entries.clear();
  }
}

describe("calculateAgencyAuditEventHash", () => {
  it("generates a 64-character hexadecimal SHA-256 hash", () => {
    const hash = calculateAgencyAuditEventHash(
      createEvent(),
      GENESIS_HASH,
      1
    );

    expect(hash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("generates different hashes for different events", () => {
    const first = calculateAgencyAuditEventHash(
      createEvent(),
      GENESIS_HASH,
      1
    );

    const second = calculateAgencyAuditEventHash(
      createEvent({ actorId: "user-002" }),
      GENESIS_HASH,
      1
    );

    expect(first).not.toBe(second);
  });

  it("generates different hashes for different sequence numbers", () => {
    const first = calculateAgencyAuditEventHash(
      createEvent(),
      GENESIS_HASH,
      1
    );

    const second = calculateAgencyAuditEventHash(
      createEvent(),
      GENESIS_HASH,
      2
    );

    expect(first).not.toBe(second);
  });

  it("rejects an invalid previous hash", () => {
    expect(() =>
      calculateAgencyAuditEventHash(
        createEvent(),
        "invalid",
        1
      )
    ).toThrow("Invalid previous audit hash");
  });

  it("rejects invalid sequence numbers", () => {
    expect(() =>
      calculateAgencyAuditEventHash(
        createEvent(),
        GENESIS_HASH,
        0
      )
    ).toThrow("Invalid audit sequence");

    expect(() =>
      calculateAgencyAuditEventHash(
        createEvent(),
        GENESIS_HASH,
        1.5
      )
    ).toThrow("Invalid audit sequence");
  });
});

describe("AgencyAuditChainService", () => {
  const fixedTime = new Date("2026-12-22T13:30:00.000Z");

  function setup() {
    const repository = new InMemoryAuditChainRepository();

    const events = new Map<string, AgencyAuditEvent>();

    const service = new AgencyAuditChainService(
      repository,
      () => new Date(fixedTime)
    );

    service.setEventLookup(async (eventId) => {
      const event = events.get(eventId);
      return event ? structuredClone(event) : null;
    });

    return {
      repository,
      service,
      events,
    };
  }

  it("appends the first event using the genesis hash", async () => {
    const { service, events } = setup();
    const event = createEvent();

    events.set(event.id, event);

    const result = await service.appendEvent(event);

    expect(result.success).toBe(true);
    expect(result.entry?.sequence).toBe(1);
    expect(result.entry?.previousHash).toBe(GENESIS_HASH);
    expect(result.entry?.eventHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("assigns increasing sequence numbers", async () => {
    const { service, events } = setup();

    const first = createEvent({ id: "event-001" });
    const second = createEvent({ id: "event-002" });

    events.set(first.id, first);
    events.set(second.id, second);

    const firstResult = await service.appendEvent(first);
    const secondResult = await service.appendEvent(second);

    expect(firstResult.entry?.sequence).toBe(1);
    expect(secondResult.entry?.sequence).toBe(2);
  });

  it("links each entry to the preceding event hash", async () => {
    const { service, events } = setup();

    const first = createEvent({ id: "event-001" });
    const second = createEvent({ id: "event-002" });

    events.set(first.id, first);
    events.set(second.id, second);

    const firstResult = await service.appendEvent(first);
    const secondResult = await service.appendEvent(second);

    expect(secondResult.entry?.previousHash).toBe(
      firstResult.entry?.eventHash
    );
  });

  it("uses the injected clock for chain timestamps", async () => {
    const { service, events } = setup();
    const event = createEvent();

    events.set(event.id, event);

    const result = await service.appendEvent(event);

    expect(result.entry?.timestamp).toBe(fixedTime.toISOString());
  });

  it("verifies an intact chain", async () => {
    const { service, events } = setup();

    const first = createEvent({ id: "event-001" });
    const second = createEvent({ id: "event-002" });

    events.set(first.id, first);
    events.set(second.id, second);

    await service.appendEvent(first);
    await service.appendEvent(second);

    const verification = await service.verifyChain();

    expect(verification.valid).toBe(true);
    expect(verification.verifiedEntries).toBe(2);
  });

  it("detects a changed event after it was appended", async () => {
    const { service, events } = setup();
    const event = createEvent();

    events.set(event.id, event);
    await service.appendEvent(event);

    events.set(
      event.id,
      createEvent({
        actorId: "unauthorized-user",
      })
    );

    const verification = await service.verifyChain();

    expect(verification.valid).toBe(false);
    expect(verification.failedSequence).toBe(1);
    expect(verification.reason).toBe("Audit event hash mismatch");
  });

  it("detects a missing original audit event", async () => {
    const { service, events } = setup();
    const event = createEvent();

    events.set(event.id, event);
    await service.appendEvent(event);

    events.delete(event.id);

    const verification = await service.verifyChain();

    expect(verification.valid).toBe(false);
    expect(verification.reason).toBe(
      "Original audit event is unavailable"
    );
  });

  it("detects a modified previous hash", async () => {
    const { service, repository, events } = setup();
    const event = createEvent();

    events.set(event.id, event);
    await service.appendEvent(event);

    repository.tamperForTesting(1, {
      previousHash: "f".repeat(64),
    });

    const verification = await service.verifyChain();

    expect(verification.valid).toBe(false);
    expect(verification.reason).toBe(
      "Previous hash does not match"
    );
  });

  it("detects a sequence gap", async () => {
    const { service, repository, events } = setup();

    const event = createEvent();
    events.set(event.id, event);

    const result = await service.appendEvent(event);

    if (!result.entry) {
      throw new Error("Expected an audit chain entry");
    }

    repository.tamperForTesting(1, {
      sequence: 2,
    });

    const verification = await service.verifyChain();

    expect(verification.valid).toBe(false);
    expect(verification.reason).toBe(
      "Audit sequence gap or ordering violation"
    );
  });

  it("fails verification safely when repository access fails", async () => {
    const { service, repository } = setup();

    vi.spyOn(repository, "findAll").mockRejectedValue(
      new Error("Private storage details")
    );

    const verification = await service.verifyChain();

    expect(verification.valid).toBe(false);
    expect(verification.reason).toBe(
      "Audit chain verification failed"
    );
  });

  it("returns a safe failure when event lookup is not configured", async () => {
    const repository = new InMemoryAuditChainRepository();

    const service = new AgencyAuditChainService(repository);

    const event = createEvent();

    const result = await service.appendEvent(event);

    expect(result.success).toBe(true);

    const verification = await service.verifyChain();

    expect(verification.valid).toBe(false);
    expect(verification.reason).toBe(
      "Original audit event is unavailable"
    );
  });
});
