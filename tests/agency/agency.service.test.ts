
/**
 * Munisible Task Force 2.0
 * Agency Service Tests
 *
 * Tests agency registration, retrieval, validation,
 * duplicate prevention, and participation lifecycle operations.
 */

import { beforeEach, describe, expect, it } from "vitest";

import {
  AgencyService,
  type AgencyIdGenerator,
  type AgencyServiceClock,
} from "../../src/agency/agency.service.js";

import {
  DuplicateAgencyError,
  InMemoryAgencyRepository,
} from "../../src/agency/agency.repository.js";

import type {
  AgencyRegistrationInput,
} from "../../src/agency/agency.types.js";

class TestClock implements AgencyServiceClock {
  private current = new Date("2026-12-22T12:00:00.000Z");

  now(): Date {
    return new Date(this.current);
  }

  advance(milliseconds: number): void {
    this.current = new Date(
      this.current.getTime() + milliseconds,
    );
  }
}

class TestIdGenerator implements AgencyIdGenerator {
  private counter = 0;

  generate(): string {
    this.counter += 1;
    return `agency-test-${this.counter}`;
  }
}

const validRegistration: AgencyRegistrationInput = {
  legalName: "Vigo County Community Services",
  displayName: "Vigo Community Services",
  agencyType: "SOCIAL_SERVICES",

  primaryContact: {
    name: "Jordan Example",
    title: "Agency Coordinator",
    email: "coordinator@example.org",
    phone: "812-555-0100",
  },

  address: {
    street: "100 Main Street",
    city: "Terre Haute",
    state: "Indiana",
    postalCode: "47807",
    country: "United States",
  },

  serviceCategories: [
    "Housing Assistance",
    "Family Support",
    "Community Referrals",
  ],
};

describe("AgencyService", () => {
  let repository: InMemoryAgencyRepository;
  let clock: TestClock;
  let idGenerator: TestIdGenerator;
  let service: AgencyService;

  beforeEach(() => {
    repository = new InMemoryAgencyRepository();
    clock = new TestClock();
    idGenerator = new TestIdGenerator();

    service = new AgencyService({
      repository,
      clock,
      idGenerator,
    });
  });

  describe("registerAgency", () => {
    it("registers a valid agency in the prospective state", async () => {
      const result = await service.registerAgency({
        input: validRegistration,
      });

      expect(result.success).toBe(true);
      expect(result.data?.id).toBe("agency-test-1");
      expect(result.data?.participationStatus).toBe("PROSPECTIVE");
      expect(result.data?.legalName).toBe(
        "Vigo County Community Services",
      );
      expect(result.data?.createdAt).toBe(
        "2026-12-22T12:00:00.000Z",
      );
    });

    it("normalizes names, email addresses, and categories", async () => {
      const input: AgencyRegistrationInput = {
        ...validRegistration,
        legalName: "  Community Support Agency  ",
        displayName: "  Community Support  ",
        primaryContact: {
          ...validRegistration.primaryContact,
          email: "  CONTACT@EXAMPLE.ORG  ",
        },
        serviceCategories: [" Housing ", " Family Support "],
      };

      const result = await service.registerAgency({ input });

      expect(result.success).toBe(true);
      expect(result.data?.legalName).toBe(
        "Community Support Agency",
      );
      expect(result.data?.displayName).toBe("Community Support");
      expect(result.data?.primaryContact?.email).toBe(
        "contact@example.org",
      );
      expect(result.data?.serviceCategories).toEqual([
        "Housing",
        "Family Support",
      ]);
    });

    it("rejects missing agency names", async () => {
      const input = {
        ...validRegistration,
        legalName: "",
      };

      const result = await service.registerAgency({
        input: input as AgencyRegistrationInput,
      });

      expect(result.success).toBe(false);
      expect(result.errors).toContain(
        "Legal agency name is required.",
      );
      expect(await repository.count()).toBe(0);
    });

    it("rejects invalid contact email addresses", async () => {
      const input: AgencyRegistrationInput = {
        ...validRegistration,
        primaryContact: {
          ...validRegistration.primaryContact,
          email: "not-an-email",
        },
      };

      const result = await service.registerAgency({ input });

      expect(result.success).toBe(false);
      expect(result.errors).toContain(
        "A valid primary contact email is required.",
      );
    });

    it("rejects duplicate service categories", async () => {
      const input: AgencyRegistrationInput = {
        ...validRegistration,
        serviceCategories: ["Housing", " housing "],
      };

      const result = await service.registerAgency({ input });

      expect(result.success).toBe(false);
      expect(result.errors.some((error) =>
        error.includes("Duplicate service category"),
      )).toBe(true);
    });

    it("rejects unsupported agency types", async () => {
      const input = {
        ...validRegistration,
        agencyType: "UNRECOGNIZED",
      };

      const result = await service.registerAgency({
        input: input as unknown as AgencyRegistrationInput,
      });

      expect(result.success).toBe(false);
      expect(result.errors).toContain(
        "Agency type is not supported.",
      );
    });

    it("rejects duplicate legal agency names", async () => {
      await service.registerAgency({
        input: validRegistration,
      });

      const duplicate = await service.registerAgency({
        input: {
          ...validRegistration,
          displayName: "Another Display Name",
        },
      });

      expect(duplicate.success).toBe(false);
      expect(await repository.count()).toBe(1);
    });
  });

  describe("getAgency", () => {
    it("retrieves an existing agency", async () => {
      const registered = await service.registerAgency({
        input: validRegistration,
      });

      const result = await service.getAgency(
        registered.data!.id,
      );

      expect(result.success).toBe(true);
      expect(result.data?.displayName).toBe(
        "Vigo Community Services",
      );
    });

    it("returns an error for an unknown agency", async () => {
      const result = await service.getAgency("missing-agency");

      expect(result.success).toBe(false);
      expect(result.errors).toContain("Agency was not found.");
    });

    it("rejects empty agency identifiers", async () => {
      const result = await service.getAgency(" ");

      expect(result.success).toBe(false);
      expect(result.errors).toContain(
        "A valid agency identifier is required.",
      );
    });
  });

  describe("listAgencies", () => {
    it("returns reduced agency summaries", async () => {
      await service.registerAgency({
        input: validRegistration,
      });

      const result = await service.listAgencies();

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data?.[0]).toEqual({
        agencyId: "agency-test-1",
        displayName: "Vigo Community Services",
        agencyType: "SOCIAL_SERVICES",
        participationStatus: "PROSPECTIVE",
        serviceCategories: [
          "Housing Assistance",
          "Family Support",
          "Community Referrals",
        ],
      });
    });
  });

  describe("changeParticipationStatus", () => {
    it("supports the prospective-to-invited transition", async () => {
      const registered = await service.registerAgency({
        input: validRegistration,
      });

      const result = await service.changeParticipationStatus({
        agencyId: registered.data!.id,
        nextStatus: "INVITED",
        changedBy: "platform-admin-1",
        reason: "Formal invitation issued.",
      });

      expect(result.success).toBe(true);
      expect(result.data?.previousStatus).toBe("PROSPECTIVE");
      expect(result.data?.newStatus).toBe("INVITED");
    });

    it("rejects an invalid lifecycle transition", async () => {
      const registered = await service.registerAgency({
        input: validRegistration,
      });

      const result = await service.changeParticipationStatus({
        agencyId: registered.data!.id,
        nextStatus: "ACTIVE",
        changedBy: "platform-admin-1",
        reason: "Attempted direct activation.",
      });

      expect(result.success).toBe(false);
      expect(result.errors[0]).toContain(
        "Transition from PROSPECTIVE to ACTIVE",
      );
    });

    it("requires a meaningful status-change reason", async () => {
      const registered = await service.registerAgency({
        input: validRegistration,
      });

      const result = await service.changeParticipationStatus({
        agencyId: registered.data!.id,
        nextStatus: "INVITED",
        changedBy: "platform-admin-1",
        reason: "No",
      });

      expect(result.success).toBe(false);
      expect(result.errors[0]).toContain(
        "at least five characters",
      );
    });

    it("requires the actor identifier", async () => {
      const registered = await service.registerAgency({
        input: validRegistration,
      });

      const result = await service.changeParticipationStatus({
        agencyId: registered.data!.id,
        nextStatus: "INVITED",
        changedBy: " ",
        reason: "Invitation issued.",
      });

      expect(result.success).toBe(false);
      expect(result.errors).toContain(
        "The actor identifier is required.",
      );
    });

    it("records approval information when an agency is approved", async () => {
      const registered = await service.registerAgency({
        input: validRegistration,
      });

      await service.changeParticipationStatus({
        agencyId: registered.data!.id,
        nextStatus: "INVITED",
        changedBy: "platform-admin-1",
        reason: "Invitation issued.",
      });

      await service.changeParticipationStatus({
        agencyId: registered.data!.id,
        nextStatus: "PENDING_REVIEW",
        changedBy: "platform-admin-1",
        reason: "Application submitted for review.",
      });

      const approved = await service.changeParticipationStatus({
        agencyId: registered.data!.id,
        nextStatus: "APPROVED",
        changedBy: "review-officer-1",
        reason: "Participation review approved.",
      });

      expect(approved.success).toBe(true);

      const stored = await service.getAgency(
        registered.data!.id,
      );

      expect(stored.data?.participationStatus).toBe("APPROVED");
      expect(stored.data?.approvedBy).toBe("review-officer-1");
      expect(stored.data?.approvedAt).toBe(
        "2026-12-22T12:00:00.000Z",
      );
    });

    it("does not modify storage when the agency does not exist", async () => {
      const result = await service.changeParticipationStatus({
        agencyId: "missing-agency",
        nextStatus: "INVITED",
        changedBy: "platform-admin-1",
        reason: "Invitation issued.",
      });

      expect(result.success).toBe(false);
      expect(result.errors).toContain("Agency was not found.");
      expect(await repository.count()).toBe(0);
    });
  });

  describe("repository isolation", () => {
    it("does not expose mutable internal agency objects", async () => {
      const registered = await service.registerAgency({
        input: validRegistration,
      });

      const firstRead = await repository.findById(
        registered.data!.id,
      );

      firstRead!.displayName = "Tampered Name";

      const secondRead = await repository.findById(
        registered.data!.id,
      );

      expect(secondRead?.displayName).toBe(
        "Vigo Community Services",
      );
    });
  });

  describe("duplicate error behavior", () => {
    it("identifies duplicate agency names at repository level", async () => {
      const first = await service.registerAgency({
        input: validRegistration,
      });

      expect(first.success).toBe(true);

      const duplicate = {
        ...first.data!,
        id: "agency-test-duplicate",
      };

      await expect(
        repository.create(duplicate),
      ).rejects.toBeInstanceOf(DuplicateAgencyError);
    });
  });
});
