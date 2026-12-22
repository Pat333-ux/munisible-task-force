
/**
 * Munisible Task Force 2.0
 * Agency Service Layer
 *
 * Provides agency registration, retrieval, listing, and
 * participation lifecycle operations.
 *
 * Persistence is supplied through an injected repository.
 * This module does not assume a particular database schema.
 */

import {
  type AgencyId,
  type AgencyRecord,
  type AgencyRegistrationInput,
  type AgencyStatusChange,
  type AgencySummary,
  type AgencyUserId,
  type AgencyParticipationStatus,
  type AgencyValidationResult,
  isValidAgencyStatusTransition,
  toAgencySummary,
} from "./agency.types.js";

import {
  normalizeAgencyRegistration,
  validateAgencyRegistration,
  validateAgencyStatusTransition,
} from "./agency.validation.js";

export interface AgencyRepository {
  create(agency: AgencyRecord): Promise<AgencyRecord>;

  findById(id: AgencyId): Promise<AgencyRecord | null>;

  list(): Promise<AgencyRecord[]>;

  update(
    id: AgencyId,
    updates: Partial<AgencyRecord>,
  ): Promise<AgencyRecord | null>;
}

export interface AgencyServiceClock {
  now(): Date;
}

export interface AgencyIdGenerator {
  generate(): AgencyId;
}

export interface AgencyServiceDependencies {
  repository: AgencyRepository;
  clock: AgencyServiceClock;
  idGenerator: AgencyIdGenerator;
}

export interface AgencyServiceResult<T> {
  success: boolean;
  data?: T;
  errors: string[];
}

export interface RegisterAgencyCommand {
  input: AgencyRegistrationInput;
}

export interface ChangeAgencyStatusCommand {
  agencyId: AgencyId;
  nextStatus: AgencyParticipationStatus;
  changedBy: AgencyUserId;
  reason: string;
}

function success<T>(data: T): AgencyServiceResult<T> {
  return {
    success: true,
    data,
    errors: [],
  };
}

function failure<T = never>(
  ...errors: string[]
): AgencyServiceResult<T> {
  return {
    success: false,
    errors,
  };
}

function toIsoString(date: Date): string {
  if (Number.isNaN(date.getTime())) {
    throw new Error("Agency service clock returned an invalid date.");
  }

  return date.toISOString();
}

function validateReason(reason: string): AgencyValidationResult {
  const errors: string[] = [];

  if (typeof reason !== "string" || reason.trim().length < 5) {
    errors.push("A status-change reason of at least five characters is required.");
  }

  if (typeof reason === "string" && reason.length > 1000) {
    errors.push("Status-change reason exceeds the maximum length.");
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export class AgencyService {
  constructor(
    private readonly dependencies: AgencyServiceDependencies,
  ) {}

  /**
   * Registers an agency in the PROSPECTIVE state.
   *
   * Registration does not grant operational access.
   * Approval and activation are separate lifecycle operations.
   */
  async registerAgency(
    command: RegisterAgencyCommand,
  ): Promise<AgencyServiceResult<AgencyRecord>> {
    const validation = validateAgencyRegistration(command.input);

    if (!validation.valid) {
      return failure(...validation.errors);
    }

    const normalized = normalizeAgencyRegistration(command.input);
    const now = toIsoString(this.dependencies.clock.now());

    const agency: AgencyRecord = {
      id: this.dependencies.idGenerator.generate(),
      legalName: normalized.legalName,
      displayName: normalized.displayName,
      agencyType: normalized.agencyType,
      participationStatus: "PROSPECTIVE",
      primaryContact: normalized.primaryContact,
      address: normalized.address,
      serviceCategories: normalized.serviceCategories,
      createdAt: now,
      updatedAt: now,
    };

    const created = await this.dependencies.repository.create(agency);

    return success(created);
  }

  /**
   * Retrieves an agency by its identifier.
   */
  async getAgency(
    agencyId: AgencyId,
  ): Promise<AgencyServiceResult<AgencyRecord>> {
    if (!agencyId || !agencyId.trim()) {
      return failure("A valid agency identifier is required.");
    }

    const agency = await this.dependencies.repository.findById(agencyId);

    if (!agency) {
      return failure("Agency was not found.");
    }

    return success(agency);
  }

  /**
   * Lists agency summaries.
   *
   * This method intentionally returns reduced information.
   */
  async listAgencies(): Promise<AgencyServiceResult<AgencySummary[]>> {
    const agencies = await this.dependencies.repository.list();

    return success(agencies.map(toAgencySummary));
  }

  /**
   * Changes an agency's participation status.
   *
   * This method checks lifecycle validity but does not authenticate
   * the actor. Callers must enforce authorization before invoking it.
   */
  async changeParticipationStatus(
    command: ChangeAgencyStatusCommand,
  ): Promise<AgencyServiceResult<AgencyStatusChange>> {
    const reasonValidation = validateReason(command.reason);

    if (!reasonValidation.valid) {
      return failure(...reasonValidation.errors);
    }

    if (!command.changedBy || !command.changedBy.trim()) {
      return failure("The actor identifier is required.");
    }

    const agency = await this.dependencies.repository.findById(
      command.agencyId,
    );

    if (!agency) {
      return failure("Agency was not found.");
    }

    const transitionValidation = validateAgencyStatusTransition(
      agency.participationStatus,
      command.nextStatus,
    );

    if (!transitionValidation.valid) {
      return failure(...transitionValidation.errors);
    }

    if (
      !isValidAgencyStatusTransition(
        agency.participationStatus,
        command.nextStatus,
      )
    ) {
      return failure("Agency status transition was rejected.");
    }

    const changedAt = toIsoString(this.dependencies.clock.now());

    const updates: Partial<AgencyRecord> = {
      participationStatus: command.nextStatus,
      updatedAt: changedAt,
    };

    if (command.nextStatus === "APPROVED") {
      updates.approvedAt = changedAt;
      updates.approvedBy = command.changedBy;
    }

    if (command.nextStatus === "SUSPENDED") {
      updates.suspendedAt = changedAt;
      updates.suspensionReason = command.reason.trim();
    }

    if (command.nextStatus === "TERMINATED") {
      updates.terminatedAt = changedAt;
      updates.terminationReason = command.reason.trim();
    }

    const updated = await this.dependencies.repository.update(
      agency.id,
      updates,
    );

    if (!updated) {
      return failure("Agency could not be updated.");
    }

    const statusChange: AgencyStatusChange = {
      agencyId: agency.id,
      previousStatus: agency.participationStatus,
      newStatus: updated.participationStatus,
      changedBy: command.changedBy,
      changedAt,
      reason: command.reason.trim(),
    };

    return success(statusChange);
  }
}
