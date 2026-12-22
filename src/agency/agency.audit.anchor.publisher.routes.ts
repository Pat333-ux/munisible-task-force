import type {
  AgencyAuditAnchor,
} from "./agency.audit.anchor";

import type {
  AuditAnchorPublicationReceipt,
  AgencyAuditAnchorPublisher,
  AuditAnchorPublicationRepository,
} from "./agency.audit.anchor.publisher";

/**
 * Authenticated identity supplied by trusted middleware.
 */
export interface AuditPublicationActor {
  userId: string;
  agencyId: string;
  roles: string[];
  permissions: string[];
  active: boolean;
}

/**
 * Framework-neutral request.
 */
export interface AuditPublicationRouteRequest {
  params: {
    anchorId?: string;
  };

  actor?: AuditPublicationActor;
}

/**
 * Framework-neutral response.
 */
export interface AuditPublicationRouteResponse<T = unknown> {
  statusCode: number;
  body: T;
}

/**
 * Anchor lookup must use a trusted persistence adapter.
 */
export interface AuditAnchorLookup {
  findById(
    anchorId: string
  ): Promise<AgencyAuditAnchor | null>;
}

/**
 * Authorization is delegated to the application's trusted
 * authorization layer.
 */
export interface AuditPublicationAuthorization {
  authorize(
    actor: AuditPublicationActor,
    requirement: {
      permission: "audit:export" | "audit:read";
      platformRole: "PLATFORM_ADMIN";
    }
  ): Promise<boolean>;
}

export interface AuditPublicationRouteDependencies {
  publisher: AgencyAuditAnchorPublisher;

  anchorLookup: AuditAnchorLookup;

  publicationRepository:
    AuditAnchorPublicationRepository;

  authorization: AuditPublicationAuthorization;
}

interface PublicRouteError {
  error: {
    code: string;
    message: string;
  };
}

function response<T>(
  statusCode: number,
  body: T
): AuditPublicationRouteResponse<T> {
  return {
    statusCode,
    body,
  };
}

function unauthorized(): AuditPublicationRouteResponse<PublicRouteError> {
  return response(401, {
    error: {
      code: "UNAUTHENTICATED",
      message: "Authentication is required",
    },
  });
}

function forbidden(): AuditPublicationRouteResponse<PublicRouteError> {
  return response(403, {
    error: {
      code: "FORBIDDEN",
      message: "You are not authorized to access this operation",
    },
  });
}

function invalidRequest(): AuditPublicationRouteResponse<PublicRouteError> {
  return response(400, {
    error: {
      code: "INVALID_REQUEST",
      message: "A valid audit anchor identifier is required",
    },
  });
}

function notFound(): AuditPublicationRouteResponse<PublicRouteError> {
  return response(404, {
    error: {
      code: "ANCHOR_NOT_FOUND",
      message: "The requested audit anchor was not found",
    },
  });
}

async function authorize(
  actor: AuditPublicationActor | undefined,
  dependencies: AuditPublicationRouteDependencies,
  permission: "audit:export" | "audit:read"
): Promise<boolean> {
  if (
    !actor ||
    !actor.userId ||
    !actor.agencyId ||
    actor.active !== true
  ) {
    return false;
  }

  return dependencies.authorization.authorize(
    actor,
    {
      permission,
      platformRole: "PLATFORM_ADMIN",
    }
  );
}

/**
 * POST /api/v1/agency-audit-anchors/:anchorId/publish
 *
 * Publishes an existing signed audit checkpoint.
 */
export function createPublishAuditAnchorHandler(
  dependencies: AuditPublicationRouteDependencies
) {
  return async (
    request: AuditPublicationRouteRequest
  ): Promise<AuditPublicationRouteResponse> => {
    if (!request.params.anchorId?.trim()) {
      return invalidRequest();
    }

    if (!request.actor) {
      return unauthorized();
    }

    let permitted: boolean;

    try {
      permitted = await authorize(
        request.actor,
        dependencies,
        "audit:export"
      );
    } catch {
      return response(503, {
        error: {
          code: "AUTHORIZATION_UNAVAILABLE",
          message: "Authorization could not be completed",
        },
      });
    }

    if (!permitted) {
      return forbidden();
    }

    let anchor: AgencyAuditAnchor | null;

    try {
      anchor = await dependencies.anchorLookup.findById(
        request.params.anchorId
      );
    } catch {
      return response(503, {
        error: {
          code: "ANCHOR_LOOKUP_FAILED",
          message: "The audit checkpoint could not be retrieved",
        },
      });
    }

    if (!anchor) {
      return notFound();
    }

    const result = await dependencies.publisher.publishAnchor(
      anchor
    );

    if (!result.success) {
      const code = result.error?.code ?? "PUBLICATION_FAILED";

      const statusCode =
        code === "PUBLICATION_ALREADY_EXISTS" ? 409 :
        code === "INVALID_ANCHOR" ||
        code === "INVALID_SIGNATURE" ? 422 :
        code === "PROVIDER_UNAVAILABLE" ? 503 :
        500;

      return response(statusCode, {
        error: {
          code,
          message: result.error?.message ??
            "Checkpoint publication failed",
        },
      });
    }

    return response(201, {
      publication: result.receipt,
    });
  };
}

/**
 * GET /api/v1/agency-audit-anchors/:anchorId/publication
 *
 * Retrieves the publication receipt for a checkpoint.
 */
export function createGetAuditAnchorPublicationHandler(
  dependencies: AuditPublicationRouteDependencies
) {
  return async (
    request: AuditPublicationRouteRequest
  ): Promise<AuditPublicationRouteResponse> => {
    if (!request.params.anchorId?.trim()) {
      return invalidRequest();
    }

    if (!request.actor) {
      return unauthorized();
    }

    let permitted: boolean;

    try {
      permitted = await authorize(
        request.actor,
        dependencies,
        "audit:read"
      );
    } catch {
      return response(503, {
        error: {
          code: "AUTHORIZATION_UNAVAILABLE",
          message: "Authorization could not be completed",
        },
      });
    }

    if (!permitted) {
      return forbidden();
    }

    let receipt: AuditAnchorPublicationReceipt | null;

    try {
      receipt =
        await dependencies.publicationRepository.findByAnchorId(
          request.params.anchorId
        );
    } catch {
      return response(503, {
        error: {
          code: "PUBLICATION_LOOKUP_FAILED",
          message: "The publication record could not be retrieved",
        },
      });
    }

    if (!receipt) {
      return response(404, {
        error: {
          code: "PUBLICATION_NOT_FOUND",
          message: "No publication receipt exists for this checkpoint",
        },
      });
    }

    return response(200, {
      publication: receipt,
    });
  };
}

/**
 * Combined handler factory.
 */
export function createAuditAnchorPublicationHandlers(
  dependencies: AuditPublicationRouteDependencies
) {
  return {
    publish: createPublishAuditAnchorHandler(dependencies),
    getPublication:
      createGetAuditAnchorPublicationHandler(dependencies),
  };
}
