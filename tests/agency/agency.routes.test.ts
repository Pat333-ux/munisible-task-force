
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createAgencyRouteHandlers,
  type AgencyRouteRequest,
  type AgencyRouteResponse
} from "../../src/agency/agency.routes";

import type { AgencyService } from "../../src/agency/agency.service";
import type { AgencyUser } from "../../src/agency/agency.types";

const AGENCY_ID = "agency-test-001";
const USER_ID = "user-test-001";

const agencyRecord = {
  id: AGENCY_ID,
  legalName: "Community Support Organization",
  displayName: "Community Support",
  type: "SOCIAL_SERVICES",
  participationStatus: "PROSPECTIVE"
};

const activeAgencyUser = {
  id: USER_ID,
  agencyId: AGENCY_ID,
  status: "ACTIVE",
  roles: ["AGENCY_ADMIN"],
  permissions: ["agency:read", "agency:update"]
} as unknown as AgencyUser;

const platformAdmin = {
  id: "platform-admin-001",
  agencyId: AGENCY_ID,
  status: "ACTIVE",
  roles: ["PLATFORM_ADMIN"],
  permissions: []
} as unknown as AgencyUser;

function makeRequest(
  overrides: Partial<AgencyRouteRequest> = {}
): AgencyRouteRequest {
  return {
    params: {},
    authenticatedUser: activeAgencyUser,
    ...overrides
  };
}

function createDependencies() {
  const agencyService = {
    registerAgency: vi.fn(),
    getAgency: vi.fn(),
    listAgencies: vi.fn(),
    changeParticipationStatus: vi.fn()
  };

  const authorization = {
    authorize: vi.fn().mockResolvedValue({
      authorized: true
    })
  };

  const handlers = createAgencyRouteHandlers({
    agencyService: agencyService as unknown as AgencyService,
    authorization
  });

  return {
    agencyService,
    authorization,
    handlers
  };
}

function expectError(
  response: AgencyRouteResponse,
  statusCode: number,
  code: string
) {
  expect(response.statusCode).toBe(statusCode);
  expect(response.body.success).toBe(false);
  expect(response.body.error?.code).toBe(code);
}

describe("Agency API route handlers", () => {
  let dependencies: ReturnType<typeof createDependencies>;

  beforeEach(() => {
    dependencies = createDependencies();
  });

  describe("POST /agencies", () => {
    it("rejects unauthenticated registration requests", async () => {
      const response = await dependencies.handlers.register(
        makeRequest({
          authenticatedUser: undefined,
          body: { legalName: "Example Organization" }
        })
      );

      expectError(response, 401, "UNAUTHENTICATED");
      expect(
        dependencies.agencyService.registerAgency
      ).not.toHaveBeenCalled();
    });

    it("rejects a non-object registration body", async () => {
      const response = await dependencies.handlers.register(
        makeRequest({ body: null })
      );

      expectError(response, 400, "INVALID_REQUEST");
    });

    it("creates a prospective agency registration", async () => {
      dependencies.agencyService.registerAgency.mockResolvedValue({
        success: true,
        data: agencyRecord
      });

      const registration = {
        legalName: "Community Support Organization",
        displayName: "Community Support",
        type: "SOCIAL_SERVICES",
        primaryContact: {
          name: "Agency Contact",
          email: "contact@example.org"
        },
        serviceCategories: ["HOUSING"]
      };

      const response = await dependencies.handlers.register(
        makeRequest({ body: registration })
      );

      expect(response.statusCode).toBe(201);
      expect(response.body.success).toBe(true);
      expect(
        dependencies.agencyService.registerAgency
      ).toHaveBeenCalledWith(registration);
    });

    it("returns a controlled error when registration is rejected", async () => {
      dependencies.agencyService.registerAgency.mockResolvedValue({
        success: false,
        error: "VALIDATION_FAILED"
      });

      const response = await dependencies.handlers.register(
        makeRequest({
          body: { legalName: "Invalid Organization" }
        })
      );

      expectError(
        response,
        400,
        "AGENCY_REGISTRATION_REJECTED"
      );
    });
  });

  describe("GET /agencies/:agencyId", () => {
    it("rejects unauthenticated requests", async () => {
      const response = await dependencies.handlers.get(
        makeRequest({
          authenticatedUser: undefined,
          params: { agencyId: AGENCY_ID }
        })
      );

      expectError(response, 401, "UNAUTHENTICATED");
    });

    it("rejects requests without an agency identifier", async () => {
      const response = await dependencies.handlers.get(
        makeRequest({ params: {} })
      );

      expectError(response, 400, "MISSING_AGENCY_ID");
    });

    it("requires agency read authorization", async () => {
      dependencies.authorization.authorize.mockResolvedValue({
        authorized: false
      });

      const response = await dependencies.handlers.get(
        makeRequest({
          params: { agencyId: AGENCY_ID }
        })
      );

      expectError(response, 403, "FORBIDDEN");

      expect(
        dependencies.authorization.authorize
      ).toHaveBeenCalledWith(
        activeAgencyUser,
        {
          agencyId: AGENCY_ID,
          permission: "agency:read"
        }
      );

      expect(
        dependencies.agencyService.getAgency
      ).not.toHaveBeenCalled();
    });

    it("returns the agency when access is authorized", async () => {
      dependencies.agencyService.getAgency.mockResolvedValue({
        success: true,
        data: agencyRecord
      });

      const response = await dependencies.handlers.get(
        makeRequest({
          params: { agencyId: AGENCY_ID }
        })
      );

      expect(response.statusCode).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toEqual(agencyRecord);
    });

    it("returns not found when the agency does not exist", async () => {
      dependencies.agencyService.getAgency.mockResolvedValue({
        success: false,
        error: "NOT_FOUND"
      });

      const response = await dependencies.handlers.get(
        makeRequest({
          params: { agencyId: AGENCY_ID }
        })
      );

      expectError(response, 404, "AGENCY_NOT_FOUND");
    });
  });

  describe("GET /agencies", () => {
    it("rejects unauthenticated requests", async () => {
      const response = await dependencies.handlers.list(
        makeRequest({ authenticatedUser: undefined })
      );

      expectError(response, 401, "UNAUTHENTICATED");
    });

    it("rejects users without the platform administrator role", async () => {
      const response = await dependencies.handlers.list(
        makeRequest()
      );

      expectError(response, 403, "FORBIDDEN");
      expect(
        dependencies.agencyService.listAgencies
      ).not.toHaveBeenCalled();
    });

    it("allows platform administrators to list agencies", async () => {
      dependencies.agencyService.listAgencies.mockResolvedValue({
        success: true,
        data: [agencyRecord]
      });

      const response = await dependencies.handlers.list(
        makeRequest({
          authenticatedUser: platformAdmin
        })
      );

      expect(response.statusCode).toBe(200);
      expect(response.body.data).toEqual([agencyRecord]);
    });

    it("returns a controlled error when the registry cannot be listed", async () => {
      dependencies.agencyService.listAgencies.mockResolvedValue({
        success: false,
        error: "DATABASE_ERROR"
      });

      const response = await dependencies.handlers.list(
        makeRequest({
          authenticatedUser: platformAdmin
        })
      );

      expectError(response, 500, "AGENCY_LIST_FAILED");
    });
  });

  describe("PATCH /agencies/:agencyId/status", () => {
    it("rejects unauthenticated requests", async () => {
      const response = await dependencies.handlers.changeStatus(
        makeRequest({
          authenticatedUser: undefined,
          params: { agencyId: AGENCY_ID }
        })
      );

      expectError(response, 401, "UNAUTHENTICATED");
    });

    it("rejects users who are not platform administrators", async () => {
      const response = await dependencies.handlers.changeStatus(
        makeRequest({
          params: { agencyId: AGENCY_ID },
          body: {
            status: "APPROVED",
            reason: "Review completed."
          }
        })
      );

      expectError(response, 403, "FORBIDDEN");
      expect(
        dependencies.agencyService.changeParticipationStatus
      ).not.toHaveBeenCalled();
    });

    it("rejects a missing agency identifier", async () => {
      const response = await dependencies.handlers.changeStatus(
        makeRequest({
          authenticatedUser: platformAdmin,
          params: {},
          body: {
            status: "APPROVED",
            reason: "Review completed."
          }
        })
      );

      expectError(response, 400, "MISSING_AGENCY_ID");
    });

    it("rejects a non-object status-change body", async () => {
      const response = await dependencies.handlers.changeStatus(
        makeRequest({
          authenticatedUser: platformAdmin,
          params: { agencyId: AGENCY_ID },
          body: null
        })
      );

      expectError(response, 400, "INVALID_REQUEST");
    });

    it("rejects incomplete status-change data", async () => {
      const response = await dependencies.handlers.changeStatus(
        makeRequest({
          authenticatedUser: platformAdmin,
          params: { agencyId: AGENCY_ID },
          body: { status: "APPROVED" }
        })
      );

      expectError(response, 400, "INVALID_STATUS_CHANGE");
    });

    it("records the authenticated administrator as the actor", async () => {
      dependencies.agencyService.changeParticipationStatus.mockResolvedValue({
        success: true,
        data: {
          ...agencyRecord,
          participationStatus: "APPROVED"
        }
      });

      const response = await dependencies.handlers.changeStatus(
        makeRequest({
          authenticatedUser: platformAdmin,
          params: { agencyId: AGENCY_ID },
          body: {
            status: "APPROVED",
            reason: "Governance review completed."
          }
        })
      );

      expect(response.statusCode).toBe(200);

      expect(
        dependencies.agencyService.changeParticipationStatus
      ).toHaveBeenCalledWith({
        agencyId: AGENCY_ID,
        status: "APPROVED",
        changedBy: platformAdmin.id,
        reason: "Governance review completed."
      });
    });

    it("returns a controlled error when a status change is rejected", async () => {
      dependencies.agencyService.changeParticipationStatus.mockResolvedValue({
        success: false,
        error: "INVALID_TRANSITION"
      });

      const response = await dependencies.handlers.changeStatus(
        makeRequest({
          authenticatedUser: platformAdmin,
          params: { agencyId: AGENCY_ID },
          body: {
            status: "APPROVED",
            reason: "Governance review completed."
          }
        })
      );

      expectError(response, 400, "STATUS_CHANGE_REJECTED");
    });
  });

  describe("Authentication boundary", () => {
    it("rejects inactive users", async () => {
      const inactiveUser = {
        ...activeAgencyUser,
        status: "SUSPENDED"
      } as unknown as AgencyUser;

      const response = await dependencies.handlers.get(
        makeRequest({
          authenticatedUser: inactiveUser,
          params: { agencyId: AGENCY_ID }
        })
      );

      expectError(response, 401, "UNAUTHENTICATED");
    });

    it("does not accept a user identity supplied in the request body", async () => {
      const response = await dependencies.handlers.get(
        makeRequest({
          authenticatedUser: undefined,
          params: { agencyId: AGENCY_ID },
          body: {
            authenticatedUser: platformAdmin
          }
        })
      );

      expectError(response, 401, "UNAUTHENTICATED");
    });
  });
});
