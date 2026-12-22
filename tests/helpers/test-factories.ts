
import type {
  AgencyRegistrationInput
} from "../../src/agency/agency.types";

/**
 * Creates reusable agency registration test data.
 *
 * The caller supplies a valid agencyType from the
 * application's AgencyRegistrationInput type.
 */
export function createAgencyRegistrationInput(
  agencyType: AgencyRegistrationInput["agencyType"],
  overrides: Partial<AgencyRegistrationInput> = {}
): AgencyRegistrationInput {
  const defaults: AgencyRegistrationInput = {
    legalName: "Example Community Services Organization",
    displayName: "Example Community Services",
    agencyType,
    primaryContact: {
      name: "Test Contact",
      email: "contact@example.test",
      title: "Program Coordinator",
      phone: "555-0100"
    },
    address: {
      street: "100 Test Avenue",
      city: "Terre Haute",
      state: "IN",
      country: "United States",
      postalCode: "47807"
    },
    serviceCategories: [
      "housing",
      "family-support",
      "community-resources"
    ]
  };

  return {
    ...defaults,
    ...overrides,
    primaryContact: {
      ...defaults.primaryContact,
      ...overrides.primaryContact
    },
    address: overrides.address === undefined
      ? defaults.address
      : overrides.address
  };
}
