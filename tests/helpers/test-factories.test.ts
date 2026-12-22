
import { describe, expect, it } from "vitest";

import {
  createAgencyRegistrationInput
} from "./test-factories";

describe("createAgencyRegistrationInput", () => {
  it("creates an agency registration input with supplied agency type", () => {
    const input = createAgencyRegistrationInput(
      "community-organization"
    );

    expect(input.legalName).toBe(
      "Example Community Services Organization"
    );

    expect(input.displayName).toBe(
      "Example Community Services"
    );

    expect(input.agencyType).toBe(
      "community-organization"
    );
  });

  it("applies top-level overrides", () => {
    const input = createAgencyRegistrationInput(
      "community-organization",
      {
        legalName: "Test Housing Partnership",
        displayName: "Test Housing"
      }
    );

    expect(input.legalName).toBe(
      "Test Housing Partnership"
    );

    expect(input.displayName).toBe("Test Housing");
  });

  it("preserves default contact fields when one is overridden", () => {
    const input = createAgencyRegistrationInput(
      "community-organization",
      {
        primaryContact: {
          email: "updated@example.test"
        } as never
      }
    );

    expect(input.primaryContact.email).toBe(
      "updated@example.test"
    );

    expect(input.primaryContact.name).toBe(
      "Test Contact"
    );
  });

  it("does not mutate the original default fixture", () => {
    const first = createAgencyRegistrationInput(
      "community-organization"
    );

    const second = createAgencyRegistrationInput(
      "community-organization",
      {
        legalName: "Another Organization"
      }
    );

    expect(first.legalName).not.toBe(second.legalName);
  });
});
