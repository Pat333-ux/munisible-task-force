
/**
 * Munisible Task Force 2.0
 * Agency Authorization Engine
 *
 * Enforces application-level agency-scoped authorization.
 *
 * Authentication must occur before these checks.
 * This module does not verify passwords, tokens, signatures,
 * or the legal authority of an organization.
 */

import type {
  AgencyAuthorization,
  AgencyId,
  AgencyPermission,
  AgencyRole,
  AgencyUser,
} from "./agency.types.js";

export interface AuthorizationContext {
  user: AgencyUser;
  targetAgencyId: AgencyId;
  requiredPermission: AgencyPermission;
  authorizationRecords: AgencyAuthorization[];
  now?: Date;
}

export interface AuthorizationResult {
  authorized: boolean;
  reason:
    | "AUTHORIZED"
    | "INVALID_CONTEXT"
    | "INACTIVE_USER"
    | "AGENCY_SCOPE_MISMATCH"
    | "MISSING_ROLE"
    | "MISSING_PERMISSION"
    | "AUTHORIZATION_EXPIRED"
    | "AUTHORIZATION_REVOKED";
}

export interface AuthorizationRequirement {
  requiredRoles?: AgencyRole[];
  requiredPermissions?: AgencyPermission[];
}

/**
 * Checks whether an authorization record is currently valid.
 */
export function isAuthorizationActive(
  authorization: AgencyAuthorization,
  now: Date = new Date(),
): boolean {
  if (authorization.revokedAt) {
    return false;
  }

  if (authorization.expiresAt) {
    const expiration = new Date(authorization.expiresAt);

    if (
      Number.isNaN(expiration.getTime()) ||
      expiration.getTime() <= now.getTime()
    ) {
      return false;
    }
  }

  return true;
}

/**
 * Finds an active authorization matching the user, agency,
 * and requested permission.
 */
export function findActiveAuthorization(
  userId: string,
  agencyId: AgencyId,
  permission: AgencyPermission,
  records: AgencyAuthorization[],
  now: Date = new Date(),
): AgencyAuthorization | undefined {
  return records.find((record) => {
    return (
      record.userId === userId &&
      record.agencyId === agencyId &&
      record.permissions.includes(permission) &&
      isAuthorizationActive(record, now)
    );
  });
}

/**
 * Checks a user's access to a particular agency.
 */
export function authorizeAgencyAccess(
  context: AuthorizationContext,
): AuthorizationResult {
  const {
    user,
    targetAgencyId,
    requiredPermission,
    authorizationRecords,
    now = new Date(),
  } = context;

  if (
    !user ||
    !targetAgencyId ||
    !requiredPermission ||
    !Array.isArray(authorizationRecords) ||
    Number.isNaN(now.getTime())
  ) {
    return {
      authorized: false,
      reason: "INVALID_CONTEXT",
    };
  }

  if (!user.active) {
    return {
      authorized: false,
      reason: "INACTIVE_USER",
    };
  }

  if (user.agencyId !== targetAgencyId) {
    return {
      authorized: false,
      reason: "AGENCY_SCOPE_MISMATCH",
    };
  }

  if (!user.permissions.includes(requiredPermission)) {
    return {
      authorized: false,
      reason: "MISSING_PERMISSION",
    };
  }

  const matchingRecord = authorizationRecords.find(
    (record) =>
      record.userId === user.id &&
      record.agencyId === targetAgencyId &&
      record.permissions.includes(requiredPermission),
  );

  if (!matchingRecord) {
    return {
      authorized: false,
      reason: "MISSING_PERMISSION",
    };
  }

  if (matchingRecord.revokedAt) {
    return {
      authorized: false,
      reason: "AUTHORIZATION_REVOKED",
    };
  }

  if (
    matchingRecord.expiresAt &&
    (
      Number.isNaN(new Date(matchingRecord.expiresAt).getTime()) ||
      new Date(matchingRecord.expiresAt).getTime() <= now.getTime()
    )
  ) {
    return {
      authorized: false,
      reason: "AUTHORIZATION_EXPIRED",
    };
  }

  return {
    authorized: true,
    reason: "AUTHORIZED",
  };
}

/**
 * Checks multiple role and permission requirements.
 */
export function authorizeAgencyOperation(
  context: AuthorizationContext,
  requirements: AuthorizationRequirement,
): AuthorizationResult {
  if (!context?.user || !requirements) {
    return {
      authorized: false,
      reason: "INVALID_CONTEXT",
    };
  }

  if (!context.user.active) {
    return {
      authorized: false,
      reason: "INACTIVE_USER",
    };
  }

  if (context.user.agencyId !== context.targetAgencyId) {
    return {
      authorized: false,
      reason: "AGENCY_SCOPE_MISMATCH",
    };
  }

  const requiredRoles = requirements.requiredRoles ?? [];

  if (
    requiredRoles.length > 0 &&
    !requiredRoles.some((role) => context.user.roles.includes(role))
  ) {
    return {
      authorized: false,
      reason: "MISSING_ROLE",
    };
  }

  const requiredPermissions = requirements.requiredPermissions ?? [];

  for (const permission of requiredPermissions) {
    const result = authorizeAgencyAccess({
      ...context,
      requiredPermission: permission,
    });

    if (!result.authorized) {
      return result;
    }
  }

  return {
    authorized: true,
    reason: "AUTHORIZED",
  };
}
