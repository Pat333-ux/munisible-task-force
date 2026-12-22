import { describe, expect, it, vi } from "vitest";

import {
  AgencyAuditDuplicateEventError,
  AgencyAuditStorageError,
  InMemoryAgencyAuditStorage,
  PersistentAgencyAuditRepository,
} from "../../src/agency/agency.audit.repository";

import type {
  AgencyAuditEvent,
  AgencyAuditRepository,
} from "../../src/agency/agency.audit";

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

describe("PersistentAgencyAuditRepository", () => {
  function createRepository(): {
    repository: AgencyAuditRepository;
    storage: InMemoryAgencyAuditStorage;
  } {
    const storage = new InMemoryAgencyAuditStorage();

    const repository = new PersistentAgencyAuditRepository(storage);

    return { repository, storage };
  }

  it("appends an audit event", async () => {
    const { repository, storage } = createRepository();
    const event = createEvent();

    await repository.append(event);

    expect(await storage.findOne(event.id)).toEqual(event);
  });

  it("rejects duplicate event identifiers", async () => {
    const { repository } = createRepository();
    const event = createEvent();

    await repository.append(event);

    await expect(repository.append(event)).rejects.toBeInstanceOf(
      AgencyAuditDuplicateEventError
    );
  });

  it("retrieves an event by identifier", async () => {
    const { repository } = createRepository();
    const event = createEvent();

    await repository.append(event);

    expect(await repository.findById(event.id)).toEqual(event);
  });

  it("returns null for an unknown event identifier", async () => {
    const { repository } = createRepository();

    expect(await repository.findById("missing-event")).toBeNull();
  });

  it("retrieves events belonging to an agency", async () => {
    const { repository } = createRepository();

    await repository.append(createEvent({ id: "event-001" }));
    await repository.append(
      createEvent({
        id: "event-002",
        agencyId: "agency-002",
      })
    );
    await repository.append(
      createEvent({
        id: "event-003",
        agencyId: "agency-001",
      })
    );

    const results = await repository.findByAgency("agency-001", 100);

    expect(results).toHaveLength(2);
    expect(results.every((event) => event.agencyId === "agency-001")).toBe(
      true
    );
  });

  it("retrieves events by correlation identifier", async () => {
    const { repository } = createRepository();

    await repository.append(createEvent({ id: "event-001" }));
    await repository.append(
      createEvent({
        id: "event-002",
        correlationId: "correlation-002",
      })
    );
    await repository.append(
      createEvent({
        id: "event-003",
      })
    );

    const results = await repository.findByCorrelationId(
      "correlation-001"
    );

    expect(results).toHaveLength(2);
    expect(
      results.every(
        (event) => event.correlationId === "correlation-001"
      )
    ).toBe(true);
  });

  it("returns isolated event objects", async () => {
    const { repository } = createRepository();
    const event = createEvent();

    await repository.append(event);

    const retrieved = await repository.findById(event.id);

    expect(retrieved).not.toBe(event);

    if (!retrieved) {
      throw new Error("Expected audit event to exist");
    }

    retrieved.metadata.source = "modified-source";

    const secondRead = await repository.findById(event.id);

    expect(secondRead?.metadata.source).toBe("agency-registration");
  });

  it("does not expose internal storage state through returned records", async () => {
    const { repository } = createRepository();
    const event = createEvent();

    await repository.append(event);

    const results = await repository.findByAgency("agency-001", 100);

    results[0].metadata.source = "external-change";

    const stored = await repository.findById(event.id);

    expect(stored?.metadata.source).toBe("agency-registration");
  });

  it("rejects invalid history limits", async () => {
    const { repository } = createRepository();

    await expect(
      repository.findByAgency("agency-001", 0)
    ).rejects.toThrow();

    await expect(
      repository.findByAgency("agency-001", 501)
    ).rejects.toThrow();
  });

  it("rejects an empty agency identifier", async () => {
    const { repository } = createRepository();

    await expect(repository.findByAgency("", 100)).rejects.toThrow();
  });

  it("rejects an empty correlation identifier", async () => {
    const { repository } = createRepository();

    await expect(
      repository.findByCorrelationId("")
    ).rejects.toThrow();
  });

  it("wraps storage failures during append", async () => {
    const storage = new InMemoryAgencyAuditStorage();

    vi.spyOn(storage, "insert").mockRejectedValue(
      new Error("Database connection details")
    );

    const repository = new PersistentAgencyAuditRepository(storage);

    await expect(
      repository.append(createEvent())
    ).rejects.toBeInstanceOf(AgencyAuditStorageError);
  });

  it("wraps storage failures during event lookup", async () => {
    const storage = new InMemoryAgencyAuditStorage();

    vi.spyOn(storage, "findOne").mockRejectedValue(
      new Error("Internal database failure")
    );

    const repository = new PersistentAgencyAuditRepository(storage);

    await expect(
      repository.findById("audit-event-001")
    ).rejects.toBeInstanceOf(AgencyAuditStorageError);
  });

  it("wraps storage failures during agency history retrieval", async () => {
    const storage = new InMemoryAgencyAuditStorage();

    vi.spyOn(storage, "findManyByAgency").mockRejectedValue(
      new Error("Internal database failure")
    );

    const repository = new PersistentAgencyAuditRepository(storage);

    await expect(
      repository.findByAgency("agency-001", 100)
    ).rejects.toBeInstanceOf(AgencyAuditStorageError);
  });

  it("wraps storage failures during correlation history retrieval", async () => {
    const storage = new InMemoryAgencyAuditStorage();

    vi.spyOn(storage, "findManyByCorrelationId").mockRejectedValue(
      new Error("Internal database failure")
    );

    const repository = new PersistentAgencyAuditRepository(storage);

    await expect(
      repository.findByCorrelationId("correlation-001")
    ).rejects.toBeInstanceOf(AgencyAuditStorageError);
  });
});

describe("InMemoryAgencyAuditStorage", () => {
  it("stores independent audit events", async () => {
    const storage = new InMemoryAgencyAuditStorage();

    const event = createEvent();

    await storage.insert(event);

    const retrieved = await storage.findOne(event.id);

    expect(retrieved).toEqual(event);
    expect(retrieved).not.toBe(event);
  });

  it("enforces unique identifiers at insertion", async () => {
    const storage = new InMemoryAgencyAuditStorage();
    const event = createEvent();

    await storage.insert(event);

    await expect(storage.insert(event)).rejects.toThrow();
  });

  it("returns all stored events", async () => {
    const storage = new InMemoryAgencyAuditStorage();

    await storage.insert(createEvent({ id: "event-001" }));
    await storage.insert(createEvent({ id: "event-002" }));

    expect(await storage.findAll()).toHaveLength(2);
  });

  it("clears records when explicitly requested by a test", async () => {
    const storage = new InMemoryAgencyAuditStorage();

    await storage.insert(createEvent());

    storage.clearForTesting();

    expect(await storage.findAll()).toHaveLength(0);
  });
});
