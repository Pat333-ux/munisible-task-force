
import {
  createAgencyRouteHandlers,
  type AgencyRouteDependencies,
  type AgencyRouteRequest,
  type AgencyRouteResponse
} from "./agency.routes";

export type AgencyHttpMethod =
  | "GET"
  | "POST"
  | "PATCH";

export type AgencyRouteHandler = (
  request: AgencyRouteRequest
) => Promise<AgencyRouteResponse>;

export type AgencyRouteAccess =
  | {
      type: "authenticated";
    }
  | {
      type: "agency_permission";
      permission: "agency:read";
    }
  | {
      type: "platform_role";
      role: "PLATFORM_ADMIN";
    };

export interface AgencyRouteDefinition {
  id: string;
  method: AgencyHttpMethod;
  path: string;
  description: string;
  access: AgencyRouteAccess;
  handler: AgencyRouteHandler;
}

export interface AgencyRouteRegistry {
  version: string;
  basePath: string;
  routes: AgencyRouteDefinition[];
}

export function createAgencyRouteRegistry(
  dependencies: AgencyRouteDependencies
): AgencyRouteRegistry {
  const handlers = createAgencyRouteHandlers(dependencies);

  return {
    version: "1.0.0",
    basePath: "/api/v1",

    routes: [
      {
        id: "agency.register",
        method: "POST",
        path: "/agencies",
        description: "Submit a prospective agency registration.",
        access: {
          type: "authenticated"
        },
        handler: handlers.register
      },
      {
        id: "agency.get",
        method: "GET",
        path: "/agencies/:agencyId",
        description: "Retrieve an agency within the caller's authorized scope.",
        access: {
          type: "agency_permission",
          permission: "agency:read"
        },
        handler: handlers.get
      },
      {
        id: "agency.list",
        method: "GET",
        path: "/agencies",
        description: "List agencies for platform administration.",
        access: {
          type: "platform_role",
          role: "PLATFORM_ADMIN"
        },
        handler: handlers.list
      },
      {
        id: "agency.change-status",
        method: "PATCH",
        path: "/agencies/:agencyId/status",
        description: "Change an agency's participation status.",
        access: {
          type: "platform_role",
          role: "PLATFORM_ADMIN"
        },
        handler: handlers.changeStatus
      }
    ]
  };
}

/**
 * Validates registry consistency at application startup.
 *
 * This checks duplicate route IDs and method/path combinations.
 * It does not replace authentication or authorization enforcement.
 */
export function validateAgencyRouteRegistry(
  registry: AgencyRouteRegistry
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const routeIds = new Set<string>();
  const routeKeys = new Set<string>();

  if (!registry.basePath.startsWith("/")) {
    errors.push("The API base path must start with '/'.");
  }

  if (!registry.version.trim()) {
    errors.push("The API version is required.");
  }

  for (const route of registry.routes) {
    if (routeIds.has(route.id)) {
      errors.push(`Duplicate route ID: ${route.id}`);
    }

    routeIds.add(route.id);

    const key = `${route.method}:${route.path}`;

    if (routeKeys.has(key)) {
      errors.push(`Duplicate route definition: ${key}`);
    }

    routeKeys.add(key);

    if (!route.path.startsWith("/")) {
      errors.push(`Route path must start with '/': ${route.id}`);
    }

    if (!route.id.trim()) {
      errors.push("A route ID cannot be empty.");
    }

    if (!route.description.trim()) {
      errors.push(`Route description is required: ${route.id}`);
    }

    if (typeof route.handler !== "function") {
      errors.push(`Route handler is missing: ${route.id}`);
    }
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

/**
 * Returns the complete route path for documentation and adapters.
 */
export function getAgencyFullRoutePath(
  registry: AgencyRouteRegistry,
  route: AgencyRouteDefinition
): string {
  const base = registry.basePath.replace(/\/+$/, "");
  const path = route.path.replace(/^\/+/, "");

  return `${base}/${path}`;
}
