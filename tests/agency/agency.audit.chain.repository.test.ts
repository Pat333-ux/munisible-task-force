import { describe, expect, it, vi } from "vitest";

import {
  AuditChainDuplicateEventError,
  AuditChainDuplicateSequenceError,
  AuditChainStorageError,
  InMemoryAuditChainStorage,
  PersistentAgencyAuditChainRepository,
} from "../../src/agency/agency.audit.chain.repository";

import type {
  AgencyAuditChainEntry,
} from "../../src/agency/agency.audit.chain";

function createEntry(
  overrides: Partial<AgencyAuditChainEntry> = {}
): AgencyAuditChainEntry {
  return {
    sequence: 1,
    eventId: "audit-event-001",
    previousHash: "0".repeat(64),
    eventHash: "a".repeat(64),
    timestamp: "2026-12-22T13:00:00.000Z",
    ...overrides,
  };
}

describe("PersistentAgencyAuditChainRepository", () => {
  function setup() {
    const storage = new InMemoryAuditChainStorage();

    const repository = new PersistentAgencyAuditChainRepository(storage);

    return { storage, repository };
  }

  it("appends a valid chain entry", async () => {
    const { repository, storage } = setup();
    const entry = createEntry();

    await repository.append(entry);

    expect(await storage.findOneBySequence(1)).toEqual(entry);
  });

  it("retrieves an entry by sequence", async () => {
    const { repository } = setup();
    const entry = createEntry();

    await repository.append(entry);

    expect(await repository.findBySequence(1)).toEqual(entry);
  });

  it("returns null for an unknown sequence", async () => {
    const { repository } = setup();

    expect(await repository.findBySequence(100)).toBeNull();
  });

  it("rejects duplicate sequence numbers", async () => {
    const { repository } = setup();

    await repository.append(createEntry());

    await expect(
      repository.append(
        createEntry({
          eventId: "audit-event-002",
        })
      )
    ).rejects.toBeInstanceOf(AuditChainDuplicateSequenceError);
  });

  it("rejects duplicate event identifiers", async () => {
    const { repository } = setup();

    await repository.append(createEntry());

    await expect(
      repository.append(
        createEntry({
          sequence: 2,
        })
      )
    ).rejects.toBeInstanceOf(AuditChainDuplicateEventError);
  });

  it("retrieves all entries in sequence order", async () => {
    const { repository } = setup();

    await repository.append(
      createEntry({
        sequence: 3,
        eventId: "event-003",
      })
    );

    await repository.append(
      createEntry({
        sequence: 1,
        eventId: "event-001",
      })
    );

    await repository.append(
      createEntry({
        sequence: 2,
        eventId: "event-002",
      })
    );

    const entries = await repository.findAll();

    expect(entries.map((entry) => entry.sequence)).toEqual([
      1,
      2,
      3,
    ]);
  });

  it("returns defensive copies of entries", async () => {
    const { repository } = setup();
    const entry = createEntry();

    await repository.append(entry);

    const retrieved = await repository.findBySequence(1);

    expect(retrieved).not.toBe(entry);

    if (!retrieved) {
      throw new Error("Expected entry to exist");
    }

    retrieved.eventHash = "f".repeat(64);

    const secondRead = await repository.findBySequence(1);

    expect(secondRead?.eventHash).toBe("a".repeat(64));
  });

  it("rejects an invalid sequence number", async () => {
    const { repository } = setup();

    await expect(
      repository.append(createEntry({ sequence: 0 }))
    ).rejects.toBeInstanceOf(AuditChainStorageError);
  });

  it("rejects an empty event identifier", async () => {
    const { repository } = setup();

    await expect(
      repository.append(createEntry({ eventId: " " }))
    ).rejects.toBeInstanceOf(AuditChainStorageError);
  });

  it("rejects an invalid previous hash", async () => {
    const { repository } = setup();

    await expect(
      repository.append(createEntry({ previousHash: "invalid" }))
    ).rejects.toBeInstanceOf(AuditChainStorageError);
  });

  it("rejects an invalid event hash", async () => {
    const { repository } = setup();

    await expect(
      repository.append(createEntry({ eventHash: "invalid" }))
    ).rejects.toBeInstanceOf(AuditChainStorageError);
  });

  it("rejects an invalid timestamp", async () => {
    const { repository } = setup();

    await expect(
      repository.append(createEntry({ timestamp: "not-a-date" }))
    ).rejects.toBeInstanceOf(AuditChainStorageError);
  });

  it("rejects invalid sequence lookups", async () => {
    const { repository } = setup();

    await expect(
      repository.findBySequence(0)
    ).rejects.toBeInstanceOf(AuditChainStorageError);

    await expect(
      repository.findBySequence(1.5)
    ).rejects.toBeInstanceOf(AuditChainStorageError);
  });

  it("wraps storage insertion failures", async () => {
    const { storage } = setup();

    vi.spyOn(storage, "insert").mockRejectedValue(
      new Error("Internal database connection details")
    );

    const repository = new PersistentAgencyAuditChainRepository(storage);

    await expect(
      repository.append(createEntry())
    ).rejects.toBeInstanceOf(AuditChainStorageError);
  });

  it("wraps storage lookup failures", async () => {
    const { storage } = setup();

    vi.spyOn(storage, "findOneBySequence").mockRejectedValue(
      new Error("Internal storage failure")
    );

    const repository = new PersistentAgencyAuditChainRepository(storage);

    await expect(
      repository.findBySequence(1)
    ).rejects.toBeInstanceOf(AuditChainStorageError);
  });

  it("wraps ordered retrieval failures", async () => {
    const { storage } = setup();

    vi.spyOn(storage, "findAllOrdered").mockRejectedValue(
      new Error("Internal storage failure")
    );

    const repository = new PersistentAgencyAuditChainRepository(storage);

    await expect(
      repository.findAll()
    ).rejects.toBeInstanceOf(AuditChainStorageError);
  });
});

describe("InMemoryAuditChainStorage", () => {
  it("stores and retrieves entries", async () => {
    const storage = new InMemoryAuditChainStorage();
    const entry = createEntry();

    await storage.insert(entry);

    expect(await storage.findOneBySequence(1)).toEqual(entry);
  });

  it("finds entries by event identifier", async () => {
    const storage = new InMemoryAuditChainStorage();
    const entry = createEntry();

    await storage.insert(entry);

    expect(
      await storage.findOneByEventId("audit-event-001")
    ).toEqual(entry);
  });

  it("returns null for unknown event identifiers", async () => {
    const storage = new InMemoryAuditChainStorage();

    expect(
      await storage.findOneByEventId("missing-event")
    ).toBeNull();
  });

  it("enforces unique sequence numbers during insertion", async () => {
    const storage = new InMemoryAuditChainStorage();

    await storage.insert(createEntry());

    await expect(
      storage.insert(
        createEntry({
          eventId: "event-002",
        })
      )
    ).rejects.toBeInstanceOf(AuditChainDuplicateSequenceError);
  });

  it("enforces unique event identifiers during insertion", async () => {
    const storage = new InMemoryAuditChainStorage();

    await storage.insert(createEntry());

    await expect(
      storage.insert(
        createEntry({
          sequence: 2,
        })
      )
    ).rejects.toBeInstanceOf(AuditChainDuplicateEventError);
  });

  it("returns entries in ascending sequence order", async () => {
    const storage = new InMemoryAuditChainStorage();

    await storage.insert(
      createEntry({
        sequence: 3,
        eventId: "event-003",
      })
    );

    await storage.insert(
      createEntry({
        sequence: 1,
        eventId: "event-001",
      })
    );

    const entries = await storage.findAllOrdered();

    expect(entries.map((entry) => entry.sequence)).toEqual([
      1,
      3,
    ]);
  });

  it("does not expose mutable internal records", async () => {
    const storage = new InMemoryAuditChainStorage();

    await storage.insert(createEntry());

    const retrieved = await storage.findOneBySequence(1);

    if (!retrieved) {
      throw new Error("Expected entry to exist");
    }

    retrieved.eventHash = "f".repeat(64);

    const stored = await storage.findOneBySequence(1);

    expect(stored?.eventHash).toBe("a".repeat(64));
  });

  it("clears test storage and its event index", async () => {
    const storage = new InMemoryAuditChainStorage();

    await storage.insert(createEntry());

    storage.clearForTesting();

    expect(await storage.findAllOrdered()).toHaveLength(0);
    expect(
      await storage.findOneByEventId("audit-event-001")
    ).toBeNull();
  });
});
