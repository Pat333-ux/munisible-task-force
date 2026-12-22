
import { describe, expect, it, vi } from "vitest";

import {
  createAgencyRouteRegistry,
  validateAgencyRouteRegistry,
  getAgencyFullRoutePath,
  type AgencyRouteRegistry
} from "../../src/agency/agency.routes.registry";

import type { AgencyRouteDependencies } from "../../src/agency/agency.routes";

function createDependencies(): AgencyRouteDependencies {
  return {
    agencyService: {
      registerAgency: vi.fn(),
      getAgency: vi.fn(),
      listAgencies: vi.fn(),
      changeParticipationStatus: vi.fn()
    } as unknown as AgencyRouteDependencies["agencyService"],

    authorization: {
      authorize: vi.fn().mockResolvedValue({
        authorized: true
      })
    }
  };
}

describe("Agency route registry", () => {
  it("creates a versioned agency API registry", () => {
    const registry = createAgencyRouteRegistry(
      createDependencies()
    );

    expect(registry.version).toBe("1.0.0");
    expect(registry.basePath).toBe("/api/v1");
    expect(registry.routes.length).toBe(4);
  });

  it("contains all expected agency endpoints", () => {
    const registry = createAgencyRouteRegistry(
      createDependencies()
    );

    const endpoints = registry.routes.map(
      ({ method, path }) => `${method} ${path}`
    );

    expect(endpoints).toContain("POST /agencies");
    expect(endpoints).toContain("GET /agencies/:agencyId");
    expect(endpoints).toContain("GET /agencies");
    expect(endpoints).toContain(
      "PATCH /agencies/:agencyId/status"
    );
  });

  it("assigns unique route identifiers", () => {
    const registry = createAgencyRouteRegistry(
      createDependencies()
    );

    const ids = registry.routes.map((route) => route.id);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it("assigns a handler to every route", () => {
    const registry = createAgencyRouteRegistry(
      createDependencies()
    );

    for (const route of registry.routes) {
      expect(typeof route.handler).toBe("function");
    }
  });

  it("defines the agency lookup permission", () => {
    const registry = createAgencyRouteRegistry(
      createDependencies()
    );

    const route = registry.routes.find(
      (item) => item.id === "agency.get"
    );

    expect(route?.access).toEqual({
      type: "agency_permission",
      permission: "agency:read"
    });
  });

  it("restricts platform-wide listing to platform administrators", () => {
    const registry = createAgencyRouteRegistry(
      createDependencies()
    );

    const route = registry.routes.find(
      (item) => item.id === "agency.list"
    );

    expect(route?.access).toEqual({
      type: "platform_role",
      role: "PLATFORM_ADMIN"
    });
  });

  it("restricts participation status changes to platform administrators", () => {
    const registry = createAgencyRouteRegistry(
      createDependencies()
    );

    const route = registry.routes.find(
      (item) => item.id === "agency.change-status"
    );

    expect(route?.access).toEqual({
      type: "platform_role",
      role: "PLATFORM_ADMIN"
    });
  });

  it("passes registry validation for the standard registry", () => {
    const registry = createAgencyRouteRegistry(
      createDependencies()
    );

    expect(
      validateAgencyRouteRegistry(registry)
    ).toEqual({
      valid: true,
      errors: []
    });
  });

  it("rejects duplicate route identifiers", () => {
    const registry = createAgencyRouteRegistry(
      createDependencies()
    );

    const duplicate: AgencyRouteRegistry = {
      ...registry,
      routes: [
        ...registry.routes,
        {
          ...registry.routes[0],
          method: "PATCH"
        }
      ]
    };

    const result = validateAgencyRouteRegistry(duplicate);

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      "Duplicate route ID: agency.register"
    );
  });

  it("rejects duplicate method and path combinations", () => {
    const registry = createAgencyRouteRegistry(
      createDependencies()
    );

    const duplicate: AgencyRouteRegistry = {
      ...registry,
      routes: [
        ...registry.routes,
        {
          ...registry.routes[0],
          id: "agency.register.duplicate"
        }
      ]
    };

    const result = validateAgencyRouteRegistry(duplicate);

    expect(result.valid).toBe(false);
    expect(
      result.errors.some((error) =>
        error.includes("Duplicate route definition")
      )
    ).toBe(true);
  });

  it("rejects malformed route definitions", () => {
    const registry = createAgencyRouteRegistry(
      createDependencies()
    );

    const malformed: AgencyRouteRegistry = {
      ...registry,
      basePath: "api/v1",
      version: " ",
      routes: [
        {
          ...registry.routes[0],
          id: "",
          path: "agencies",
          description: " ",
          handler: undefined as never
        }
      ]
    };

    const result = validateAgencyRouteRegistry(malformed);

    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("generates complete endpoint paths", () => {
    const registry = createAgencyRouteRegistry(
      createDependencies()
    );

    const route = registry.routes.find(
      (item) => item.id === "agency.get"
    );

    expect(route).toBeDefined();

    expect(
      getAgencyFullRoutePath(registry, route!)
    ).toBe("/api/v1/agencies/:agencyId");
  });

  it("normalizes trailing slashes in the base path", () => {
    const registry = createAgencyRouteRegistry(
      createDependencies()
    );

    const route = registry.routes[0];

    const modifiedRegistry = {
      ...registry,
      basePath: "/api/v1///"
    };

    expect(
      getAgencyFullRoutePath(modifiedRegistry, route)
    ).toBe("/api/v1/agencies");
  });
});
