
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  AgencyAuditService,
  type AgencyAuditClock,
  type AgencyAuditEvent,
  type AgencyAuditIdGenerator,
  type AgencyAuditRepository
} from "../../src/agency/agency.audit";

const FIXED_TIME = new Date("2026-12-22T18:00:00.000Z");

class TestAuditClock implements AgencyAuditClock {
  now(): Date {
    return new Date(FIXED_TIME);
  }
}

class TestAuditIdGenerator implements AgencyAuditIdGenerator {
  private counter = 0;

  generate(): string {
    this.counter += 1;
    return `audit-event-${this.counter}`;
  }
}

function createRepository() {
  const events: AgencyAuditEvent[] = [];

  const repository: AgencyAuditRepository = {
    append: vi.fn(async (event: AgencyAuditEvent) => {
      events.push(structuredClone(event));
    }),

    findById: vi.fn(async (eventId: string) => {
      return events.find((event) => event.id === eventId) ?? null;
    }),

    findByAgency: vi.fn(async (
      agencyId: string,
      limit: number
    ) => {
      return events
        .filter((event) => event.agencyId === agencyId)
        .slice(0, limit)
        .map((event) => structuredClone(event));
    }),

    findByCorrelationId: vi.fn(async (
      correlationId: string
    ) => {
      return events
        .filter((event) => event.correlationId === correlationId)
        .map((event) => structuredClone(event));
    })
  };

  return { repository, events };
}

describe("AgencyAuditService", () => {
  let service: AgencyAuditService;
  let repository: ReturnType<typeof createRepository>;

  const validInput = {
    eventType: "AGENCY_REGISTERED" as const,
    outcome: "SUCCESS" as const,
    actorId: "platform-user-001",
    correlationId: "corr-001",
    agencyId: "agency-001",
    resourceType: "AGENCY",
    resourceId: "agency-001",
    reason: "Initial agency registration."
  };

  beforeEach(() => {
    repository = createRepository();

    service = new AgencyAuditService(
      repository.repository,
      new TestAuditClock(),
      new TestAuditIdGenerator()
    );
  });

  it("records a valid agency audit event", async () => {
    const result = await service.record(validInput);

    expect(result.success).toBe(true);
    expect(result.event?.eventType).toBe("AGENCY_REGISTERED");
    expect(result.event?.actorId).toBe("platform-user-001");
    expect(result.event?.agencyId).toBe("agency-001");

    expect(repository.repository.append).toHaveBeenCalledTimes(1);
  });

  it("generates a unique event identifier", async () => {
    const first = await service.record(validInput);
    const second = await service.record(validInput);

    expect(first.event?.id).not.toBe(second.event?.id);
  });

  it("uses the trusted audit clock", async () => {
    const result = await service.record(validInput);

    expect(result.event?.occurredAt).toBe(
      FIXED_TIME.toISOString()
    );
  });

  it("preserves correlation identifiers", async () => {
    const result = await service.record(validInput);

    expect(result.event?.correlationId).toBe("corr-001");
  });

  it("rejects an empty actor identifier", async () => {
    const result = await service.record({
      ...validInput,
      actorId: " "
    });

    expect(result.success).toBe(false);
    expect(result.error).toBe("INVALID_AUDIT_IDENTITY");
    expect(repository.repository.append).not.toHaveBeenCalled();
  });

  it("rejects an empty correlation identifier", async () => {
    const result = await service.record({
      ...validInput,
      correlationId: ""
    });

    expect(result.success).toBe(false);
    expect(result.error).toBe("INVALID_AUDIT_IDENTITY");
  });

  it("rejects an empty resource type", async () => {
    const result = await service.record({
      ...validInput,
      resourceType: " "
    });

    expect(result.success).toBe(false);
    expect(result.error).toBe("INVALID_AUDIT_IDENTITY");
  });

  it("rejects an oversized correlation identifier", async () => {
    const result = await service.record({
      ...validInput,
      correlationId: "c".repeat(129)
    });

    expect(result.success).toBe(false);
    expect(result.error).toBe("AUDIT_FIELD_TOO_LONG");
  });

  it("rejects an oversized resource type", async () => {
    const result = await service.record({
      ...validInput,
      resourceType: "R".repeat(101)
    });

    expect(result.success).toBe(false);
    expect(result.error).toBe("AUDIT_FIELD_TOO_LONG");
  });

  it("rejects an oversized reason", async () => {
    const result = await service.record({
      ...validInput,
      reason: "R".repeat(501)
    });

    expect(result.success).toBe(false);
    expect(result.error).toBe("AUDIT_REASON_TOO_LONG");
  });

  it("accepts approved primitive metadata", async () => {
    const result = await service.record({
      ...validInput,
      metadata: {
        source: "agency-portal",
        revision: 2,
        approved: true,
        optionalValue: null
      }
    });

    expect(result.success).toBe(true);
    expect(result.event?.metadata).toEqual({
      source: "agency-portal",
      revision: 2,
      approved: true,
      optionalValue: null
    });
  });

  it("rejects metadata with too many entries", async () => {
    const metadata = Object.fromEntries(
      Array.from({ length: 21 }, (_, index) => [
        `field-${index}`,
        `value-${index}`
      ])
    );

    const result = await service.record({
      ...validInput,
      metadata
    });

    expect(result.success).toBe(false);
    expect(result.error).toBe("INVALID_AUDIT_METADATA");
  });

  it("rejects oversized metadata keys", async () => {
    const result = await service.record({
      ...validInput,
      metadata: {
        ["k".repeat(65)]: "value"
      }
    });

    expect(result.success).toBe(false);
    expect(result.error).toBe("INVALID_AUDIT_METADATA");
  });

  it("rejects oversized metadata string values", async () => {
    const result = await service.record({
      ...validInput,
      metadata: {
        description: "x".repeat(257)
      }
    });

    expect(result.success).toBe(false);
    expect(result.error).toBe("INVALID_AUDIT_METADATA");
  });

  it("rejects non-finite numeric metadata", async () => {
    const result = await service.record({
      ...validInput,
      metadata: {
        measurement: Number.POSITIVE_INFINITY
      }
    });

    expect(result.success).toBe(false);
    expect(result.error).toBe("INVALID_AUDIT_METADATA");
  });

  it("copies metadata rather than retaining the caller's object", async () => {
    const metadata = {
      source: "agency-portal"
    };

    const result = await service.record({
      ...validInput,
      metadata
    });

    metadata.source = "modified-after-recording";

    expect(result.event?.metadata?.source).toBe("agency-portal");
  });

  it("retrieves agency history with the requested limit", async () => {
    await service.record(validInput);
    await service.record({
      ...validInput,
      correlationId: "corr-002"
    });

    const history = await service.getAgencyHistory(
      "agency-001",
      1
    );

    expect(history).toHaveLength(1);

    expect(
      repository.repository.findByAgency
    ).toHaveBeenCalledWith("agency-001", 1);
  });

  it("rejects invalid agency history limits", async () => {
    await expect(
      service.getAgencyHistory("agency-001", 501)
    ).rejects.toThrow(
      "Audit history limit must be between 1 and 500."
    );
  });

  it("rejects empty agency identifiers", async () => {
    await expect(
      service.getAgencyHistory(" ")
    ).rejects.toThrow(
      "A valid agency ID is required."
    );
  });

  it("retrieves records using a correlation identifier", async () => {
    await service.record(validInput);
    await service.record({
      ...validInput,
      correlationId: "corr-002"
    });

    const history = await service.getCorrelationHistory(
      "corr-001"
    );

    expect(history).toHaveLength(1);
    expect(history[0].correlationId).toBe("corr-001");
  });

  it("rejects an empty correlation lookup", async () => {
    await expect(
      service.getCorrelationHistory(" ")
    ).rejects.toThrow(
      "A valid correlation ID is required."
    );
  });

  it("does not expose repository exception details", async () => {
    const failingRepository: AgencyAuditRepository = {
      ...repository.repository,
      append: vi.fn().mockRejectedValue(
        new Error("Sensitive database connection details.")
      )
    };

    const failingService = new AgencyAuditService(
      failingRepository,
      new TestAuditClock(),
      new TestAuditIdGenerator()
    );

    const result = await failingService.record(validInput);

    expect(result.success).toBe(false);
    expect(result.error).toBe("AUDIT_PERSISTENCE_FAILURE");

    expect(JSON.stringify(result)).not.toContain(
      "Sensitive database"
    );
  });

  it("does not append an event when timestamp generation is invalid", async () => {
    const invalidClock: AgencyAuditClock = {
      now: () => new Date(Number.NaN)
    };

    const invalidTimeService = new AgencyAuditService(
      repository.repository,
      invalidClock,
      new TestAuditIdGenerator()
    );

    const result = await invalidTimeService.record(validInput);

    expect(result.success).toBe(false);
    expect(result.error).toBe("INVALID_AUDIT_TIMESTAMP");
    expect(repository.repository.append).not.toHaveBeenCalled();
  });
});
