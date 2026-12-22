
/**
 * Munisible Task Force 2.0
 * Agency Repository
 *
 * Provides agency persistence contracts and an in-memory adapter.
 *
 * The in-memory implementation is intended for development and
 * automated tests. It is not a production database.
 */

import type {
  AgencyId,
  AgencyRecord,
} from "./agency.types.js";

import type {
  AgencyRepository,
} from "./agency.service.js";

export class AgencyNotFoundError extends Error {
  constructor(agencyId: AgencyId) {
    super(`Agency not found: ${agencyId}`);
    this.name = "AgencyNotFoundError";
  }
}

export class DuplicateAgencyError extends Error {
  constructor(legalName: string) {
    super(`An agency with this legal name already exists: ${legalName}`);
    this.name = "DuplicateAgencyError";
  }
}

export class InMemoryAgencyRepository implements AgencyRepository {
  private readonly agencies = new Map<AgencyId, AgencyRecord>();

  /**
   * Creates a new agency record.
   *
   * Duplicate identifiers and duplicate normalized legal names
   * are rejected.
   */
  async create(agency: AgencyRecord): Promise<AgencyRecord> {
    if (this.agencies.has(agency.id)) {
      throw new Error("Agency identifier already exists.");
    }

    const normalizedLegalName = agency.legalName
      .trim()
      .toLowerCase();

    const duplicate = Array.from(this.agencies.values()).some(
      (existing) =>
        existing.legalName.trim().toLowerCase() === normalizedLegalName,
    );

    if (duplicate) {
      throw new DuplicateAgencyError(agency.legalName);
    }

    const stored = this.clone(agency);

    this.agencies.set(stored.id, stored);

    return this.clone(stored);
  }

  /**
   * Retrieves an agency by identifier.
   */
  async findById(
    id: AgencyId,
  ): Promise<AgencyRecord | null> {
    const agency = this.agencies.get(id);

    return agency ? this.clone(agency) : null;
  }

  /**
   * Returns all agency records.
   */
  async list(): Promise<AgencyRecord[]> {
    return Array.from(this.agencies.values()).map(
      (agency) => this.clone(agency),
    );
  }

  /**
   * Updates an existing agency record.
   *
   * The identifier cannot be changed through an update.
   */
  async update(
    id: AgencyId,
    updates: Partial<AgencyRecord>,
  ): Promise<AgencyRecord | null> {
    const existing = this.agencies.get(id);

    if (!existing) {
      return null;
    }

    if (updates.id !== undefined && updates.id !== id) {
      throw new Error("Agency identifier cannot be changed.");
    }

    const updated: AgencyRecord = {
      ...existing,
      ...updates,
      id,
      updatedAt: updates.updatedAt ?? new Date().toISOString(),
    };

    this.agencies.set(id, this.clone(updated));

    return this.clone(updated);
  }

  /**
   * Deletes an agency from the development repository.
   *
   * Production agency termination should use lifecycle status
   * changes and preserve the associated audit history.
   */
  async deleteForTesting(id: AgencyId): Promise<boolean> {
    return this.agencies.delete(id);
  }

  /**
   * Returns the current number of stored agencies.
   */
  async count(): Promise<number> {
    return this.agencies.size;
  }

  /**
   * Removes all records.
   *
   * Intended exclusively for isolated test setup and teardown.
   */
  async clearForTesting(): Promise<void> {
    this.agencies.clear();
  }

  private clone(agency: AgencyRecord): AgencyRecord {
    return structuredClone(agency);
  }
}
