
/**
 * Munisible Task Force 2.0
 * Agency Authorization Security Tests
 *
 * Tests agency-scoped permissions, role requirements,
 * authorization expiration, revocation, and inactive users.
 */

import { describe, expect, it } from "vitest";

import {
  authorizeAgencyAccess,
  authorizeAgencyOperation,
  findActiveAuthorization,
  isAuthorizationActive,
} from "../../src/agency/agency.authorization.js";

import type {
  AgencyAuthorization,
  AgencyUser,
} from "../../src/agency/agency.types.js";

const NOW = new Date("2026-12-22T13:00:00.000Z");

const activeUser: AgencyUser = {
  id: "user-001",
  agencyId: "agency-vigo-health",
  email: "coordinator@example.org",
  displayName: "Agency Coordinator",
  roles: ["CASE_COORDINATOR"],
  permissions: [
    "referral:create",
    "referral:read",
    "referral:update",
  ],
  active: true,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-22T12:00:00.000Z",
};

const activeAuthorization: AgencyAuthorization = {
  id: "authorization-001",
  agencyId: "agency-vigo-health",
  userId: "user-001",
  permissions: [
    "referral:create",
    "referral:read",
    "referral:update",
  ],
  grantedAt: "2026-12-01T10:00:00.000Z",
  grantedBy: "agency-admin-001",
  reason: "Approved case coordination responsibilities.",
};

describe("Agency authorization", () => {
  describe("isAuthorizationActive", () => {
    it("accepts a non-revoked authorization without an expiration", () => {
      expect(
        isAuthorizationActive(activeAuthorization, NOW),
      ).toBe(true);
    });

    it("accepts an authorization that expires in the future", () => {
      const authorization: AgencyAuthorization = {
        ...activeAuthorization,
        expiresAt: "2027-01-01T00:00:00.000Z",
      };

      expect(isAuthorizationActive(authorization, NOW)).toBe(true);
    });

    it("rejects an expired authorization", () => {
      const authorization: AgencyAuthorization = {
        ...activeAuthorization,
        expiresAt: "2026-12-22T12:00:00.000Z",
      };

      expect(isAuthorizationActive(authorization, NOW)).toBe(false);
    });

    it("rejects an authorization that has been revoked", () => {
      const authorization: AgencyAuthorization = {
        ...activeAuthorization,
        revokedAt: "2026-12-20T12:00:00.000Z",
      };

      expect(isAuthorizationActive(authorization, NOW)).toBe(false);
    });

    it("rejects an invalid expiration timestamp", () => {
      const authorization: AgencyAuthorization = {
        ...activeAuthorization,
        expiresAt: "not-a-date",
      };

      expect(isAuthorizationActive(authorization, NOW)).toBe(false);
    });
  });

  describe("findActiveAuthorization", () => {
    it("finds a matching active permission", () => {
      const result = findActiveAuthorization(
        "user-001",
        "agency-vigo-health",
        "referral:read",
        [activeAuthorization],
        NOW,
      );

      expect(result).toEqual(activeAuthorization);
    });

    it("does not find a permission belonging to another agency", () => {
      const result = findActiveAuthorization(
        "user-001",
        "agency-vigo-social",
        "referral:read",
        [activeAuthorization],
        NOW,
      );

      expect(result).toBeUndefined();
    });

    it("does not find an ungranted permission", () => {
      const result = findActiveAuthorization(
        "user-001",
        "agency-vigo-health",
        "audit:export",
        [activeAuthorization],
        NOW,
      );

      expect(result).toBeUndefined();
    });

    it("does not find revoked permissions", () => {
      const revoked = {
        ...activeAuthorization,
        revokedAt: "2026-12-20T12:00:00.000Z",
      };

      const result = findActiveAuthorization(
        "user-001",
        "agency-vigo-health",
        "referral:read",
        [revoked],
        NOW,
      );

      expect(result).toBeUndefined();
    });
  });

  describe("authorizeAgencyAccess", () => {
    it("allows an active user with a matching permission", () => {
      const result = authorizeAgencyAccess({
        user: activeUser,
        targetAgencyId: "agency-vigo-health",
        requiredPermission: "referral:read",
        authorizationRecords: [activeAuthorization],
        now: NOW,
      });

      expect(result).toEqual({
        authorized: true,
        reason: "AUTHORIZED",
      });
    });

    it("rejects inactive users", () => {
      const result = authorizeAgencyAccess({
        user: {
          ...activeUser,
          active: false,
        },
        targetAgencyId: "agency-vigo-health",
        requiredPermission: "referral:read",
        authorizationRecords: [activeAuthorization],
        now: NOW,
      });

      expect(result.reason).toBe("INACTIVE_USER");
    });

    it("rejects cross-agency access", () => {
      const result = authorizeAgencyAccess({
        user: activeUser,
        targetAgencyId: "agency-vigo-social",
        requiredPermission: "referral:read",
        authorizationRecords: [activeAuthorization],
        now: NOW,
      });

      expect(result.reason).toBe("AGENCY_SCOPE_MISMATCH");
    });

    it("rejects missing permissions", () => {
      const result = authorizeAgencyAccess({
        user: activeUser,
        targetAgencyId: "agency-vigo-health",
        requiredPermission: "audit:export",
        authorizationRecords: [activeAuthorization],
        now: NOW,
      });

      expect(result.reason).toBe("MISSING_PERMISSION");
    });

    it("rejects expired authorization records", () => {
      const expired = {
        ...activeAuthorization,
        expiresAt: "2026-12-01T00:00:00.000Z",
      };

      const result = authorizeAgencyAccess({
        user: activeUser,
        targetAgencyId: "agency-vigo-health",
        requiredPermission: "referral:read",
        authorizationRecords: [expired],
        now: NOW,
      });

      expect(result.reason).toBe("AUTHORIZATION_EXPIRED");
    });

    it("rejects revoked authorization records", () => {
      const revoked = {
        ...activeAuthorization,
        revokedAt: "2026-12-20T12:00:00.000Z",
      };

      const result = authorizeAgencyAccess({
        user: activeUser,
        targetAgencyId: "agency-vigo-health",
        requiredPermission: "referral:read",
        authorizationRecords: [revoked],
        now: NOW,
      });

      expect(result.reason).toBe("AUTHORIZATION_REVOKED");
    });

    it("rejects missing authorization records", () => {
      const result = authorizeAgencyAccess({
        user: activeUser,
        targetAgencyId: "agency-vigo-health",
        requiredPermission: "referral:read",
        authorizationRecords: [],
        now: NOW,
      });

      expect(result.reason).toBe("MISSING_PERMISSION");
    });
  });

  describe("authorizeAgencyOperation", () => {
    it("allows an operation with a matching role and permission", () => {
      const result = authorizeAgencyOperation(
        {
          user: activeUser,
          targetAgencyId: "agency-vigo-health",
          requiredPermission: "referral:read",
          authorizationRecords: [activeAuthorization],
          now: NOW,
        },
        {
          requiredRoles: ["CASE_COORDINATOR"],
          requiredPermissions: [
            "referral:read",
            "referral:update",
          ],
        },
      );

      expect(result.reason).toBe("AUTHORIZED");
    });

    it("rejects a user without the required role", () => {
      const result = authorizeAgencyOperation(
        {
          user: activeUser,
          targetAgencyId: "agency-vigo-health",
          requiredPermission: "referral:read",
          authorizationRecords: [activeAuthorization],
          now: NOW,
        },
        {
          requiredRoles: ["AGENCY_ADMIN"],
          requiredPermissions: ["referral:read"],
        },
      );

      expect(result.reason).toBe("MISSING_ROLE");
    });

    it("rejects an operation when one required permission is missing", () => {
      const result = authorizeAgencyOperation(
        {
          user: activeUser,
          targetAgencyId: "agency-vigo-health",
          requiredPermission: "referral:read",
          authorizationRecords: [activeAuthorization],
          now: NOW,
        },
        {
          requiredRoles: ["CASE_COORDINATOR"],
          requiredPermissions: [
            "referral:read",
            "audit:export",
          ],
        },
      );

      expect(result.reason).toBe("MISSING_PERMISSION");
    });

    it("rejects cross-agency role operations", () => {
      const result = authorizeAgencyOperation(
        {
          user: activeUser,
          targetAgencyId: "agency-vigo-social",
          requiredPermission: "referral:read",
          authorizationRecords: [activeAuthorization],
          now: NOW,
        },
        {
          requiredRoles: ["CASE_COORDINATOR"],
          requiredPermissions: ["referral:read"],
        },
      );

      expect(result.reason).toBe("AGENCY_SCOPE_MISMATCH");
    });
  });
});
