import { describe, it, expect, beforeEach, vi } from "vitest";

import {
  PersistentAgencyAuditAnchorRepository,
  InMemoryAuditAnchorStorage,
  DuplicateAuditAnchorError,
  DuplicateAuditAnchorSequenceError,
  AuditAnchorStorageError,
} from "../../src/agency/agency.audit.anchor.repository";

import type {
  AgencyAuditAnchor,
} from "../../src/agency/agency.audit.anchor";

const HASH_A = "a".repeat(64);
const HASH_B = "b".repeat(64);
const HASH_C = "c".repeat(64);

function createAnchor(
  overrides: Partial<AgencyAuditAnchor> = {}
): AgencyAuditAnchor {
  return {
    id: "anchor-001",
    sequence: 1,
    eventId: "event-001",
    chainHeadHash: HASH_A,
    previousAnchorHash: "0".repeat(64),
    anchorHash: HASH_B,
    createdAt: "2026-12-22T12:00:00.000Z",
    createdBy: "platform-admin-001",
    ...overrides,
  };
}

describe("PersistentAgencyAuditAnchorRepository", () => {
  let storage: InMemoryAuditAnchorStorage;
  let repository: PersistentAgencyAuditAnchorRepository;

  beforeEach(() => {
    storage = new InMemoryAuditAnchorStorage();
    repository = new PersistentAgencyAuditAnchorRepository(storage);
  });

  describe("append", () => {
    it("stores a valid audit anchor", async () => {
      const anchor = createAnchor();

      await repository.append(anchor);

      const result = await repository.findLatest();

      expect(result).toEqual(anchor);
    });

    it("rejects duplicate anchor identifiers", async () => {
      const anchor = createAnchor();

      await repository.append(anchor);

      await expect(
        repository.append(anchor)
      ).rejects.toBeInstanceOf(DuplicateAuditAnchorError);
    });

    it("rejects duplicate sequence numbers", async () => {
      await repository.append(createAnchor());

      const duplicate = createAnchor({
        id: "anchor-002",
        eventId: "event-002",
        sequence: 1,
        chainHeadHash: HASH_B,
        anchorHash: HASH_C,
      });

      await expect(
        repository.append(duplicate)
      ).rejects.toBeInstanceOf(
        DuplicateAuditAnchorSequenceError
      );
    });

    it("rejects missing anchor identifiers", async () => {
      const anchor = createAnchor({ id: "" });

      await expect(
        repository.append(anchor)
      ).rejects.toBeInstanceOf(AuditAnchorStorageError);
    });

    it("rejects invalid sequence numbers", async () => {
      const anchor = createAnchor({ sequence: 0 });

      await expect(
        repository.append(anchor)
      ).rejects.toBeInstanceOf(AuditAnchorStorageError);
    });

    it("rejects malformed hashes", async () => {
      const anchor = createAnchor({
        chainHeadHash: "invalid",
      });

      await expect(
        repository.append(anchor)
      ).rejects.toBeInstanceOf(AuditAnchorStorageError);
    });

    it("rejects invalid timestamps", async () => {
      const anchor = createAnchor({
        createdAt: "not-a-date",
      });

      await expect(
        repository.append(anchor)
      ).rejects.toBeInstanceOf(AuditAnchorStorageError);
    });

    it("rejects missing creator identifiers", async () => {
      const anchor = createAnchor({
        createdBy: "",
      });

      await expect(
        repository.append(anchor)
      ).rejects.toBeInstanceOf(AuditAnchorStorageError);
    });

    it("does not modify the original anchor", async () => {
      const anchor = createAnchor();

      await repository.append(anchor);

      expect(anchor.id).toBe("anchor-001");
      expect(anchor.sequence).toBe(1);
    });
  });

  describe("findLatest", () => {
    it("returns null when no anchors exist", async () => {
      await expect(
        repository.findLatest()
      ).resolves.toBeNull();
    });

    it("returns the highest sequence checkpoint", async () => {
      await repository.append(createAnchor());

      await repository.append(
        createAnchor({
          id: "anchor-003",
          sequence: 3,
          eventId: "event-003",
          chainHeadHash: HASH_C,
          previousAnchorHash: HASH_B,
          anchorHash: HASH_A,
        })
      );

      await repository.append(
        createAnchor({
          id: "anchor-002",
          sequence: 2,
          eventId: "event-002",
          chainHeadHash: HASH_B,
          previousAnchorHash: HASH_A,
          anchorHash: HASH_C,
        })
      );

      const latest = await repository.findLatest();

      expect(latest?.sequence).toBe(3);
      expect(latest?.id).toBe("anchor-003");
    });
  });

  describe("findAll", () => {
    it("returns anchors in ascending sequence order", async () => {
      await repository.append(
        createAnchor({
          id: "anchor-003",
          sequence: 3,
          eventId: "event-003",
          chainHeadHash: HASH_C,
          previousAnchorHash: HASH_B,
          anchorHash: HASH_A,
        })
      );

      await repository.append(createAnchor());

      await repository.append(
        createAnchor({
          id: "anchor-002",
          sequence: 2,
          eventId: "event-002",
          chainHeadHash: HASH_B,
          previousAnchorHash: HASH_A,
          anchorHash: HASH_C,
        })
      );

      const anchors = await repository.findAll();

      expect(anchors.map((anchor) => anchor.sequence)).toEqual([
        1,
        2,
        3,
      ]);
    });

    it("returns an empty array when no anchors exist", async () => {
      await expect(
        repository.findAll()
      ).resolves.toEqual([]);
    });

    it("returns independent copies of stored anchors", async () => {
      await repository.append(createAnchor());

      const first = await repository.findAll();

      first[0].createdBy = "modified-user";

      const second = await repository.findAll();

      expect(second[0].createdBy).toBe("platform-admin-001");
    });
  });
});

describe("InMemoryAuditAnchorStorage", () => {
  let storage: InMemoryAuditAnchorStorage;

  beforeEach(() => {
    storage = new InMemoryAuditAnchorStorage();
  });

  it("supports direct identifier lookup", async () => {
    const anchor = createAnchor();

    await storage.insert(anchor);

    await expect(
      storage.findOneById(anchor.id)
    ).resolves.toEqual(anchor);
  });

  it("supports sequence lookup", async () => {
    const anchor = createAnchor();

    await storage.insert(anchor);

    await expect(
      storage.findOneBySequence(1)
    ).resolves.toEqual(anchor);
  });

  it("returns null for an unknown identifier", async () => {
    await expect(
      storage.findOneById("missing")
    ).resolves.toBeNull();
  });

  it("returns null for an unknown sequence", async () => {
    await expect(
      storage.findOneBySequence(999)
    ).resolves.toBeNull();
  });

  it("prevents duplicate identifiers", async () => {
    const anchor = createAnchor();

    await storage.insert(anchor);

    await expect(
      storage.insert(anchor)
    ).rejects.toBeInstanceOf(DuplicateAuditAnchorError);
  });

  it("prevents duplicate sequences", async () => {
    await storage.insert(createAnchor());

    await expect(
      storage.insert(
        createAnchor({
          id: "anchor-002",
          eventId: "event-002",
        })
      )
    ).rejects.toBeInstanceOf(
      DuplicateAuditAnchorSequenceError
    );
  });

  it("clears stored anchors for testing", async () => {
    await storage.insert(createAnchor());

    storage.clearForTesting();

    await expect(
      storage.findAllOrdered()
    ).resolves.toEqual([]);
  });
});

describe("Audit anchor storage failure handling", () => {
  it("converts unexpected storage errors into safe errors", async () => {
    const failingStorage = {
      insert: vi.fn().mockRejectedValue(
        new Error("Database credentials leaked")
      ),
      findOneById: vi.fn().mockResolvedValue(null),
      findOneBySequence: vi.fn().mockResolvedValue(null),
      findLatest: vi.fn().mockResolvedValue(null),
      findAllOrdered: vi.fn().mockResolvedValue([]),
    };

    const repository =
      new PersistentAgencyAuditAnchorRepository(
        failingStorage
      );

    await expect(
      repository.append(createAnchor())
    ).rejects.toMatchObject({
      name: "AuditAnchorStorageError",
      message: "Audit anchor storage operation failed",
    });
  });

  it("handles latest-checkpoint storage failures", async () => {
    const failingStorage = {
      insert: vi.fn(),
      findOneById: vi.fn(),
      findOneBySequence: vi.fn(),
      findLatest: vi.fn().mockRejectedValue(
        new Error("Internal database error")
      ),
      findAllOrdered: vi.fn(),
    };

    const repository =
      new PersistentAgencyAuditAnchorRepository(
        failingStorage
      );

    await expect(
      repository.findLatest()
    ).rejects.toBeInstanceOf(AuditAnchorStorageError);
  });

  it("handles history retrieval failures", async () => {
    const failingStorage = {
      insert: vi.fn(),
      findOneById: vi.fn(),
      findOneBySequence: vi.fn(),
      findLatest: vi.fn(),
      findAllOrdered: vi.fn().mockRejectedValue(
        new Error("Internal database error")
      ),
    };

    const repository =
      new PersistentAgencyAuditAnchorRepository(
        failingStorage
      );

    await expect(
      repository.findAll()
    ).rejects.toBeInstanceOf(AuditAnchorStorageError);
  });
});
