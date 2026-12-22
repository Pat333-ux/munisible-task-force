import { describe, expect, it } from "vitest";

import {
  AgencyAuditChainService,
} from "../../src/agency/agency.audit.chain";

import {
  IndependentAgencyAuditChainVerifier,
} from "../../src/agency/agency.audit.chain.verifier";

import type {
  AgencyAuditChainEntry,
  AgencyAuditChainRepository,
} from "../../src/agency/agency.audit.chain";

import type {
  AgencyAuditEvent,
  AgencyAuditRepository,
} from "../../src/agency/agency.audit";

import {
  InMemoryAuditChainStorage,
  PersistentAgencyAuditChainRepository,
} from "../../src/agency/agency.audit.chain.repository";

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

class TestAuditEventRepository implements AgencyAuditRepository {
  private readonly events = new Map<string, AgencyAuditEvent>();

  async append(event: AgencyAuditEvent): Promise<void> {
    this.events.set(event.id, structuredClone(event));
  }

  async findById(id: string): Promise<AgencyAuditEvent | null> {
    const event = this.events.get(id);
    return event ? structuredClone(event) : null;
  }

  async findByAgency(): Promise<AgencyAuditEvent[]> {
    return [...this.events.values()].map((event) =>
      structuredClone(event)
    );
  }

  async findByCorrelationId(): Promise<AgencyAuditEvent[]> {
    return [...this.events.values()].map((event) =>
      structuredClone(event)
    );
  }
}

class TestChainRepository implements AgencyAuditChainRepository {
  private entries: AgencyAuditChainEntry[] = [];

  async append(entry: AgencyAuditChainEntry): Promise<void> {
    this.entries.push(structuredClone(entry));
  }

  async findAll(): Promise<AgencyAuditChainEntry[]> {
    return structuredClone(this.entries);
  }

  async findBySequence(
    sequence: number
  ): Promise<AgencyAuditChainEntry | null> {
    const entry = this.entries.find(
      (item) => item.sequence === sequence
    );

    return entry ? structuredClone(entry) : null;
  }

  replaceForTesting(entries: AgencyAuditChainEntry[]): void {
    this.entries = structuredClone(entries);
  }
}

describe("IndependentAgencyAuditChainVerifier", () => {
  const fixedTime = new Date("2026-12-22T14:00:00.000Z");

  async function setup(eventList: AgencyAuditEvent[] = [createEvent()]) {
    const eventRepository = new TestAuditEventRepository();

    const storage = new InMemoryAuditChainStorage();

    const chainRepository =
      new PersistentAgencyAuditChainRepository(storage);

    const events = new Map<string, AgencyAuditEvent>();

    for (const event of eventList) {
      events.set(event.id, structuredClone(event));
      await eventRepository.append(event);
    }

    const chainWriter = new AgencyAuditChainService(
      chainRepository,
      () => new Date(fixedTime)
    );

    chainWriter.setEventLookup(async (id) => {
      const event = events.get(id);
      return event ? structuredClone(event) : null;
    });

    for (const event of eventList) {
      const result = await chainWriter.appendEvent(event);

      if (!result.success) {
        throw new Error("Unable to create test chain");
      }
    }

    const verifier = new IndependentAgencyAuditChainVerifier(
      chainRepository,
      eventRepository,
      () => new Date(fixedTime)
    );

    return {
      verifier,
      chainRepository,
      eventRepository,
      storage,
      events,
    };
  }

  it("verifies an intact single-event chain", async () => {
    const { verifier } = await setup();

    const report = await verifier.verify();

    expect(report.valid).toBe(true);
    expect(report.verifiedEntries).toBe(1);
    expect(report.totalEntries).toBe(1);
  });

  it("verifies a multi-event chain", async () => {
    const { verifier } = await setup([
      createEvent({ id: "event-001" }),
      createEvent({ id: "event-002", actorId: "user-002" }),
      createEvent({ id: "event-003", actorId: "user-003" }),
    ]);

    const report = await verifier.verify();

    expect(report.valid).toBe(true);
    expect(report.verifiedEntries).toBe(3);
  });

  it("detects a modified original event", async () => {
    const { verifier, eventRepository } = await setup();

    await eventRepository.append(
      createEvent({ actorId: "unauthorized-user" })
    );

    const report = await verifier.verify();

    expect(report.valid).toBe(false);
    expect(report.failedSequence).toBe(1);
    expect(report.reason).toBe("Audit event hash mismatch");
  });

  it("detects a missing original event", async () => {
    const { verifier, eventRepository } = await setup();

    const missingRepository: AgencyAuditRepository = {
      append: (event) => eventRepository.append(event),
      findById: async () => null,
      findByAgency: (agencyId, limit) =>
        eventRepository.findByAgency(agencyId, limit),
      findByCorrelationId: (correlationId) =>
        eventRepository.findByCorrelationId(correlationId),
    };

    const chainRepository = new TestChainRepository();
    const source = await setup();

    const entries = await source.chainRepository.findAll();
    chainRepository.replaceForTesting(entries);

    const missingVerifier = new IndependentAgencyAuditChainVerifier(
      chainRepository,
      missingRepository,
      () => new Date(fixedTime)
    );

    const report = await missingVerifier.verify();

    expect(report.valid).toBe(false);
    expect(report.reason).toBe(
      "Original audit event is unavailable"
    );
  });

  it("detects a sequence gap", async () => {
    const { verifier, chainRepository } = await setup([
      createEvent({ id: "event-001" }),
      createEvent({ id: "event-002" }),
    ]);

    const entries = await chainRepository.findAll();

    const malformedRepository = new TestChainRepository();

    malformedRepository.replaceForTesting(
      entries.map((entry) =>
        entry.sequence === 1
          ? { ...entry, sequence: 2 }
          : entry
      )
    );

    const { eventRepository } = await setup();

    const report = await new IndependentAgencyAuditChainVerifier(
      malformedRepository,
      eventRepository,
      () => new Date(fixedTime)
    ).verify();

    expect(report.valid).toBe(false);
    expect(report.reason).toBe(
      "Audit sequence gap or ordering violation"
    );
  });

  it("detects a modified previous hash", async () => {
    const { chainRepository, eventRepository } = await setup();

    const entries = await chainRepository.findAll();

    const alteredRepository = new TestChainRepository();

    alteredRepository.replaceForTesting([
      {
        ...entries[0],
        previousHash: "f".repeat(64),
      },
    ]);

    const verifier = new IndependentAgencyAuditChainVerifier(
      alteredRepository,
      eventRepository,
      () => new Date(fixedTime)
    );

    const report = await verifier.verify();

    expect(report.valid).toBe(false);
    expect(report.reason).toBe("Previous hash does not match");
  });

  it("detects an invalid event hash", async () => {
    const { chainRepository, eventRepository } = await setup();

    const entries = await chainRepository.findAll();

    const alteredRepository = new TestChainRepository();

    alteredRepository.replaceForTesting([
      {
        ...entries[0],
        eventHash: "invalid",
      },
    ]);

    const report = await new IndependentAgencyAuditChainVerifier(
      alteredRepository,
      eventRepository,
      () => new Date(fixedTime)
    ).verify();

    expect(report.valid).toBe(false);
    expect(report.reason).toBe("Invalid audit chain entry");
  });

  it("rejects an invalid verification limit", async () => {
    const { chainRepository, eventRepository } = await setup();

    const verifier = new IndependentAgencyAuditChainVerifier(
      chainRepository,
      eventRepository,
      () => new Date(fixedTime),
      { maximumEntries: 0 }
    );

    const report = await verifier.verify();

    expect(report.valid).toBe(false);
    expect(report.reason).toBe("Invalid verification entry limit");
  });

  it("rejects a chain exceeding its verification limit", async () => {
    const { chainRepository, eventRepository } = await setup([
      createEvent({ id: "event-001" }),
      createEvent({ id: "event-002" }),
    ]);

    const verifier = new IndependentAgencyAuditChainVerifier(
      chainRepository,
      eventRepository,
      () => new Date(fixedTime),
      { maximumEntries: 1 }
    );

    const report = await verifier.verify();

    expect(report.valid).toBe(false);
    expect(report.reason).toBe("Verification entry limit exceeded");
  });

  it("rejects an invalid expected genesis hash", async () => {
    const { chainRepository, eventRepository } = await setup();

    const verifier = new IndependentAgencyAuditChainVerifier(
      chainRepository,
      eventRepository,
      () => new Date(fixedTime),
      { expectedGenesisHash: "invalid" }
    );

    const report = await verifier.verify();

    expect(report.valid).toBe(false);
    expect(report.reason).toBe("Invalid expected genesis hash");
  });

  it("returns a failure report when chain storage is unavailable", async () => {
    const { chainRepository, eventRepository } = await setup();

    const failingRepository: AgencyAuditChainRepository = {
      append: (entry) => chainRepository.append(entry),
      findAll: async () => {
        throw new Error("Private storage details");
      },
      findBySequence: (sequence) =>
        chainRepository.findBySequence(sequence),
    };

    const verifier = new IndependentAgencyAuditChainVerifier(
      failingRepository,
      eventRepository,
      () => new Date(fixedTime)
    );

    const report = await verifier.verify();

    expect(report.valid).toBe(false);
    expect(report.reason).toBe(
      "Audit chain verification could not be completed"
    );
  });

  it("includes verification timestamps", async () => {
    const { verifier } = await setup();

    const report = await verifier.verify();

    expect(report.startedAt).toBe(fixedTime.toISOString());
    expect(report.completedAt).toBe(fixedTime.toISOString());
  });
});
