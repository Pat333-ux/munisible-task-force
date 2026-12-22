import { describe, it, expect, beforeEach, vi } from "vitest";

import {
  AgencyAuditAnchorService,
  ANCHOR_GENESIS_HASH,
  calculateAnchorHash,
} from "../../src/agency/agency.audit.anchor";

import type {
  AgencyAuditAnchor,
  AgencyAuditAnchorRepository,
} from "../../src/agency/agency.audit.anchor";

import type {
  AgencyAuditChainEntry,
  AgencyAuditChainRepository,
} from "../../src/agency/agency.audit.chain";

const HASH_A = "a".repeat(64);
const HASH_B = "b".repeat(64);
const HASH_C = "c".repeat(64);

const FIXED_DATE = new Date("2026-12-22T12:00:00.000Z");

function createChainEntry(
  overrides: Partial<AgencyAuditChainEntry> = {}
): AgencyAuditChainEntry {
  return {
    sequence: 1,
    eventId: "event-001",
    previousHash: ANCHOR_GENESIS_HASH,
    eventHash: HASH_A,
    timestamp: FIXED_DATE.toISOString(),
    ...overrides,
  };
}

function createAnchor(
  overrides: Partial<AgencyAuditAnchor> = {}
): AgencyAuditAnchor {
  const unsignedAnchor = {
    id: "anchor-001",
    sequence: 1,
    eventId: "event-001",
    chainHeadHash: HASH_A,
    previousAnchorHash: ANCHOR_GENESIS_HASH,
    createdAt: FIXED_DATE.toISOString(),
    createdBy: "platform-admin-001",
  };

  return {
    ...unsignedAnchor,
    anchorHash: calculateAnchorHash(unsignedAnchor),
    ...overrides,
  };
}

class TestChainRepository implements AgencyAuditChainRepository {
  constructor(
    private entries: AgencyAuditChainEntry[] = []
  ) {}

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

  setEntries(entries: AgencyAuditChainEntry[]): void {
    this.entries = structuredClone(entries);
  }
}

class TestAnchorRepository implements AgencyAuditAnchorRepository {
  private anchors: AgencyAuditAnchor[] = [];

  async append(anchor: AgencyAuditAnchor): Promise<void> {
    this.anchors.push(structuredClone(anchor));
  }

  async findAll(): Promise<AgencyAuditAnchor[]> {
    return structuredClone(this.anchors);
  }

  async findLatest(): Promise<AgencyAuditAnchor | null> {
    const ordered = [...this.anchors].sort(
      (a, b) => a.sequence - b.sequence
    );

    const latest = ordered[ordered.length - 1];

    return latest ? structuredClone(latest) : null;
  }

  setAnchors(anchors: AgencyAuditAnchor[]): void {
    this.anchors = structuredClone(anchors);
  }
}

describe("AgencyAuditAnchorService", () => {
  let chainRepository: TestChainRepository;
  let anchorRepository: TestAnchorRepository;
  let idGenerator: ReturnType<typeof vi.fn>;
  let service: AgencyAuditAnchorService;

  beforeEach(() => {
    chainRepository = new TestChainRepository([
      createChainEntry(),
    ]);

    anchorRepository = new TestAnchorRepository();

    idGenerator = vi.fn().mockReturnValue("anchor-001");

    service = new AgencyAuditAnchorService(
      chainRepository,
      anchorRepository,
      {
        createdBy: "platform-admin-001",
        idGenerator,
        clock: () => FIXED_DATE,
      }
    );
  });

  describe("createCheckpoint", () => {
    it("creates a checkpoint from the current audit chain head", async () => {
      const result = await service.createCheckpoint();

      expect(result.success).toBe(true);
      expect(result.anchor).toBeDefined();
      expect(result.anchor?.sequence).toBe(1);
      expect(result.anchor?.eventId).toBe("event-001");
      expect(result.anchor?.chainHeadHash).toBe(HASH_A);
    });

    it("uses the genesis hash for the first checkpoint", async () => {
      const result = await service.createCheckpoint();

      expect(result.anchor?.previousAnchorHash).toBe(
        ANCHOR_GENESIS_HASH
      );
    });

    it("generates a valid SHA-256 anchor hash", async () => {
      const result = await service.createCheckpoint();

      expect(result.anchor?.anchorHash).toMatch(/^[a-f0-9]{64}$/);
    });

    it("uses the configured creator identity", async () => {
      const result = await service.createCheckpoint();

      expect(result.anchor?.createdBy).toBe(
        "platform-admin-001"
      );
    });

    it("uses the configured clock", async () => {
      const result = await service.createCheckpoint();

      expect(result.anchor?.createdAt).toBe(
        FIXED_DATE.toISOString()
      );
    });

    it("uses the configured ID generator", async () => {
      await service.createCheckpoint();

      expect(idGenerator).toHaveBeenCalledTimes(1);
    });

    it("persists the generated checkpoint", async () => {
      const result = await service.createCheckpoint();

      const stored = await anchorRepository.findLatest();

      expect(stored).toEqual(result.anchor);
    });

    it("selects the highest sequence as the chain head", async () => {
      chainRepository.setEntries([
        createChainEntry({
          sequence: 1,
          eventId: "event-001",
          eventHash: HASH_A,
        }),
        createChainEntry({
          sequence: 3,
          eventId: "event-003",
          previousHash: HASH_B,
          eventHash: HASH_C,
        }),
        createChainEntry({
          sequence: 2,
          eventId: "event-002",
          previousHash: HASH_A,
          eventHash: HASH_B,
        }),
      ]);

      const result = await service.createCheckpoint();

      expect(result.anchor?.sequence).toBe(3);
      expect(result.anchor?.eventId).toBe("event-003");
      expect(result.anchor?.chainHeadHash).toBe(HASH_C);
    });

    it("links a new checkpoint to the previous anchor hash", async () => {
      await service.createCheckpoint();

      idGenerator.mockReturnValue("anchor-002");

      chainRepository.setEntries([
        createChainEntry({
          sequence: 2,
          eventId: "event-002",
          previousHash: HASH_A,
          eventHash: HASH_B,
        }),
      ]);

      const secondResult = await service.createCheckpoint();

      expect(secondResult.success).toBe(true);
      expect(secondResult.anchor?.previousAnchorHash).toBe(
        (await anchorRepository.findLatest())?.anchorHash
      );
    });

    it("rejects an empty audit chain", async () => {
      chainRepository.setEntries([]);

      const result = await service.createCheckpoint();

      expect(result.success).toBe(false);
      expect(result.error).toBe(
        "Cannot anchor an empty audit chain"
      );
    });

    it("rejects an invalid chain head sequence", async () => {
      chainRepository.setEntries([
        createChainEntry({ sequence: 0 }),
      ]);

      const result = await service.createCheckpoint();

      expect(result.success).toBe(false);
      expect(result.error).toBe("Audit chain head is invalid");
    });

    it("rejects an invalid chain head hash", async () => {
      chainRepository.setEntries([
        createChainEntry({ eventHash: "invalid-hash" }),
      ]);

      const result = await service.createCheckpoint();

      expect(result.success).toBe(false);
      expect(result.error).toBe("Audit chain head is invalid");
    });

    it("rejects a missing creator identity", async () => {
      const invalidService = new AgencyAuditAnchorService(
        chainRepository,
        anchorRepository,
        {
          createdBy: "",
          idGenerator,
          clock: () => FIXED_DATE,
        }
      );

      const result = await invalidService.createCheckpoint();

      expect(result.success).toBe(false);
      expect(result.error).toBe(
        "Anchor creator identity is required"
      );
    });

    it("rejects an invalid generated anchor ID", async () => {
      const invalidService = new AgencyAuditAnchorService(
        chainRepository,
        anchorRepository,
        {
          createdBy: "platform-admin-001",
          idGenerator: () => "",
          clock: () => FIXED_DATE,
        }
      );

      const result = await invalidService.createCheckpoint();

      expect(result.success).toBe(false);
      expect(result.error).toBe(
        "Generated anchor metadata is invalid"
      );
    });

    it("returns a safe failure when persistence fails", async () => {
      const failingRepository: AgencyAuditAnchorRepository = {
        append: vi.fn().mockRejectedValue(
          new Error("Sensitive database details")
        ),
        findAll: vi.fn().mockResolvedValue([]),
        findLatest: vi.fn().mockResolvedValue(null),
      };

      const failingService = new AgencyAuditAnchorService(
        chainRepository,
        failingRepository,
        {
          createdBy: "platform-admin-001",
          idGenerator: () => "anchor-failure",
          clock: () => FIXED_DATE,
        }
      );

      const result = await failingService.createCheckpoint();

      expect(result.success).toBe(false);
      expect(result.error).toBe(
        "Unable to create audit checkpoint"
      );
    });
  });

  describe("verifyAnchors", () => {
    it("accepts an empty anchor history", async () => {
      const result = await service.verifyAnchors();

      expect(result.valid).toBe(true);
      expect(result.verifiedAnchors).toBe(0);
    });

    it("verifies a valid single checkpoint", async () => {
      anchorRepository.setAnchors([createAnchor()]);

      const result = await service.verifyAnchors();

      expect(result.valid).toBe(true);
      expect(result.verifiedAnchors).toBe(1);
    });

    it("verifies a valid linked checkpoint history", async () => {
      const first = createAnchor();

      const secondUnsigned = {
        id: "anchor-002",
        sequence: 2,
        eventId: "event-002",
        chainHeadHash: HASH_B,
        previousAnchorHash: first.anchorHash,
        createdAt: FIXED_DATE.toISOString(),
        createdBy: "platform-admin-001",
      };

      const second: AgencyAuditAnchor = {
        ...secondUnsigned,
        anchorHash: calculateAnchorHash(secondUnsigned),
      };

      anchorRepository.setAnchors([first, second]);

      const result = await service.verifyAnchors();

      expect(result.valid).toBe(true);
      expect(result.verifiedAnchors).toBe(2);
    });

    it("verifies checkpoints regardless of retrieval order", async () => {
      const first = createAnchor();

      const secondUnsigned = {
        id: "anchor-002",
        sequence: 2,
        eventId: "event-002",
        chainHeadHash: HASH_B,
        previousAnchorHash: first.anchorHash,
        createdAt: FIXED_DATE.toISOString(),
        createdBy: "platform-admin-001",
      };

      const second: AgencyAuditAnchor = {
        ...secondUnsigned,
        anchorHash: calculateAnchorHash(secondUnsigned),
      };

      anchorRepository.setAnchors([second, first]);

      const result = await service.verifyAnchors();

      expect(result.valid).toBe(true);
      expect(result.verifiedAnchors).toBe(2);
    });

    it("detects a modified anchor hash", async () => {
      const anchor = createAnchor({
        anchorHash: HASH_C,
      });

      anchorRepository.setAnchors([anchor]);

      const result = await service.verifyAnchors();

      expect(result.valid).toBe(false);
      expect(result.failedAnchorId).toBe("anchor-001");
      expect(result.reason).toBe("Anchor hash mismatch");
    });

    it("detects a broken previous-anchor link", async () => {
      const anchor = createAnchor({
        previousAnchorHash: HASH_C,
      });

      anchorRepository.setAnchors([anchor]);

      const result = await service.verifyAnchors();

      expect(result.valid).toBe(false);
      expect(result.reason).toBe(
        "Previous anchor hash mismatch"
      );
    });

    it("detects a malformed chain-head hash", async () => {
      const anchor = createAnchor({
        chainHeadHash: "invalid",
      });

      anchorRepository.setAnchors([anchor]);

      const result = await service.verifyAnchors();

      expect(result.valid).toBe(false);
      expect(result.reason).toBe("Invalid anchor entry");
    });

    it("detects duplicate or decreasing checkpoint sequences", async () => {
      const first = createAnchor();

      const secondUnsigned = {
        id: "anchor-002",
        sequence: 1,
        eventId: "event-002",
        chainHeadHash: HASH_B,
        previousAnchorHash: first.anchorHash,
        createdAt: FIXED_DATE.toISOString(),
        createdBy: "platform-admin-001",
      };

      const second: AgencyAuditAnchor = {
        ...secondUnsigned,
        anchorHash: calculateAnchorHash(secondUnsigned),
      };

      anchorRepository.setAnchors([first, second]);

      const result = await service.verifyAnchors();

      expect(result.valid).toBe(false);
      expect(result.reason).toBe(
        "Anchor sequence must increase"
      );
    });

    it("detects a checkpoint with an invalid sequence", async () => {
      const anchor = createAnchor({
        sequence: 0,
      });

      anchorRepository.setAnchors([anchor]);

      const result = await service.verifyAnchors();

      expect(result.valid).toBe(false);
      expect(result.reason).toBe("Invalid anchor entry");
    });

    it("returns a safe failure when anchor history cannot be read", async () => {
      const failingRepository: AgencyAuditAnchorRepository = {
        append: vi.fn(),
        findAll: vi.fn().mockRejectedValue(
          new Error("Internal storage details")
        ),
        findLatest: vi.fn().mockResolvedValue(null),
      };

      const failingService = new AgencyAuditAnchorService(
        chainRepository,
        failingRepository,
        {
          createdBy: "platform-admin-001",
          idGenerator: () => "anchor-test",
          clock: () => FIXED_DATE,
        }
      );

      const result = await failingService.verifyAnchors();

      expect(result.valid).toBe(false);
      expect(result.verifiedAnchors).toBe(0);
      expect(result.reason).toBe(
        "Anchor verification failed"
      );
    });
  });
});

describe("calculateAnchorHash", () => {
  it("returns a 64-character SHA-256 hash", () => {
    const anchor = {
      id: "anchor-001",
      sequence: 1,
      eventId: "event-001",
      chainHeadHash: HASH_A,
      previousAnchorHash: ANCHOR_GENESIS_HASH,
      createdAt: FIXED_DATE.toISOString(),
      createdBy: "platform-admin-001",
    };

    expect(calculateAnchorHash(anchor)).toMatch(
      /^[a-f0-9]{64}$/
    );
  });

  it("returns the same hash for identical anchor data", () => {
    const anchor = {
      id: "anchor-001",
      sequence: 1,
      eventId: "event-001",
      chainHeadHash: HASH_A,
      previousAnchorHash: ANCHOR_GENESIS_HASH,
      createdAt: FIXED_DATE.toISOString(),
      createdBy: "platform-admin-001",
    };

    expect(calculateAnchorHash(anchor)).toBe(
      calculateAnchorHash(anchor)
    );
  });

  it("changes the hash when checkpoint data changes", () => {
    const anchor = {
      id: "anchor-001",
      sequence: 1,
      eventId: "event-001",
      chainHeadHash: HASH_A,
      previousAnchorHash: ANCHOR_GENESIS_HASH,
      createdAt: FIXED_DATE.toISOString(),
      createdBy: "platform-admin-001",
    };

    const modified = {
      ...anchor,
      createdBy: "different-admin",
    };

    expect(calculateAnchorHash(anchor)).not.toBe(
      calculateAnchorHash(modified)
    );
  });
});
